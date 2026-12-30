import * as API from "hassu-common/graphql/apiModel";
import { IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { requirePermissionLuku, requirePermissionMuokkaa } from "../../user";
import { assertIsDefined } from "../../util/assertions";
import { auditLog } from "../../logger";
import projektiDatabase from "../dynamoKutsut";
import { getHyvaksymisEsityksenPoistetutTiedostot, getHyvaksymisEsityksenUudetLadatutTiedostot } from "../getLadatutTiedostot";
import { adaptLadatutTiedostotToSave } from "../adaptToSave/adaptLadatutTiedostotToSave";
import { persistFile } from "../s3Calls/persistFile";
import { deleteFilesUnderSpecifiedVaihe } from "../s3Calls/deleteFiles";
import { MUOKATTAVA_HYVAKSYMISESITYS_PATH } from "../../tiedostot/paths";
import { validateVaiheOnAktiivinen } from "../validateVaiheOnAktiivinen";

export default async function lataaAllekirjoitettuHyvaksymisEsitys(input: API.LataaAllekirjoitettuHyvaksymisEsitysInput): Promise<string> {
  const kayttaja = requirePermissionLuku();
  const { oid, versio, hyvaksymisEsitys } = input;
  const projektiInDB = await projektiDatabase.loadProjektiByOid(oid);
  assertIsDefined(projektiInDB, "projekti pitää olla olemassa");

  requirePermissionMuokkaa(projektiInDB);
  if (versio !== projektiInDB.versio) {
    throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
  }
  if (
    projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.HYVAKSYTTY ||
    projektiInDB.julkaistuHyvaksymisEsitys?.lahetyskohde !== API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA
  ) {
    throw new IllegalArgumentError("Allekirjoitetun hyväksymisesityksen voi ladata vasta allekirjoittajalle lähettämisen jälkeen.");
  }
  if (!hyvaksymisEsitys.length) {
    throw new IllegalArgumentError("Allekirjoitettu hyväksymisesitys on ladattava ennen muokkaustilan avaamista.");
  }

  await validateVaiheOnAktiivinen(projektiInDB);

  const oldMuokattavaHyvaksymisEsitys = projektiInDB.muokattavaHyvaksymisEsitys;
  const oldFileUuids = new Set(oldMuokattavaHyvaksymisEsitys?.hyvaksymisEsitys?.map((tiedosto) => tiedosto.uuid));
  if (!hyvaksymisEsitys.some((tiedosto) => !oldFileUuids.has(tiedosto.uuid))) {
    throw new IllegalArgumentError("Allekirjoitetun hyväksymisesityksen lataaminen edellyttää uuden tiedoston lisäämistä.");
  }

  const uudetHyvaksymisEsitysTiedostot = adaptLadatutTiedostotToSave(oldMuokattavaHyvaksymisEsitys?.hyvaksymisEsitys, hyvaksymisEsitys);
  const paivitetytTiedostot: API.HyvaksymisEsitysInput = { hyvaksymisEsitys };
  const paivitettyMuokattavaHyvaksymisEsitys = {
    ...oldMuokattavaHyvaksymisEsitys,
    hyvaksymisEsitys: uudetHyvaksymisEsitysTiedostot,
  };
  const poistetutTiedostot = getHyvaksymisEsityksenPoistetutTiedostot(oldMuokattavaHyvaksymisEsitys, paivitettyMuokattavaHyvaksymisEsitys);
  if (poistetutTiedostot.length) {
    await deleteFilesUnderSpecifiedVaihe(oid, MUOKATTAVA_HYVAKSYMISESITYS_PATH, poistetutTiedostot);
  }

  const uudetTiedostot = getHyvaksymisEsityksenUudetLadatutTiedostot(oldMuokattavaHyvaksymisEsitys, paivitetytTiedostot);
  await Promise.all(
    uudetTiedostot.map((ladattuTiedosto) => persistFile({ oid, ladattuTiedosto, vaihePrefix: MUOKATTAVA_HYVAKSYMISESITYS_PATH }))
  );

  const muokattavaHyvaksymisEsitys = {
    ...oldMuokattavaHyvaksymisEsitys,
    hyvaksymisEsitys: uudetHyvaksymisEsitysTiedostot,
    tila: API.HyvaksymisTila.MUOKKAUS,
    lahetyskohde: null,
    palautusSyy: null,
  };
  assertIsDefined(kayttaja.uid, "Nykyisellä käyttäjällä on oltava uid");
  auditLog.info("Lataa allekirjoitettu hyväksymisesitys ja avaa muokkaustila", { oid, versio });
  await projektiDatabase.tallennaMuokattavaHyvaksymisEsitys({
    oid,
    versio,
    muokattavaHyvaksymisEsitys,
    muokkaaja: kayttaja.uid,
  });
  return oid;
}
