import * as API from "hassu-common/graphql/apiModel";
import { requirePermissionLuku, requirePermissionMuokkaa } from "../../user/userService";
import { IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { omit } from "lodash";
import { JulkaistuHyvaksymisEsitys, MuokattavaHyvaksymisEsitys } from "../../database/model";
import { getHyvaksymisEsityksenLadatutTiedostot } from "../getLadatutTiedostot";
import getHyvaksymisEsityksenAineistot from "../getAineistot";
import { deleteFilesUnderSpecifiedVaihe } from "../s3Calls/deleteFiles";
import { JULKAISTU_HYVAKSYMISESITYS_PATH, MUOKATTAVA_HYVAKSYMISESITYS_PATH } from "../../tiedostot/paths";
import { copyFilesFromVaiheToAnother } from "../s3Calls/copyFiles";
import { assertIsDefined } from "../../util/assertions";
import projektiDatabase, { HyvaksymisEsityksenTiedot } from "../dynamoKutsut";
import { palautaTiedostotPalautuspisteesta, poistaTiedostojenPalautuspiste } from "../tiedostojenPalautuspiste";

export default async function suljeHyvaksymisEsityksenMuokkaus(input: API.TilaMuutosInput): Promise<string> {
  const kayttaja = requirePermissionLuku();
  const { oid, versio } = input;
  const projektiInDB = await projektiDatabase.haeProjektinTiedotHyvaksymisEsityksesta(oid);
  validate(projektiInDB);
  if (versio !== projektiInDB.versio) {
    throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
  }
  const sailytetaanHyvaksymisEsitysTiedostot =
    projektiInDB.julkaistuHyvaksymisEsitys?.lahetyskohde === API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA;
  const palautuspiste = sailytetaanHyvaksymisEsitysTiedostot ? projektiInDB.hyvaksymisEsityksenTiedostojenPalautuspiste : undefined;
  const hyvaksymisEsitysTiedostot = palautuspiste?.tiedostot ?? projektiInDB.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys ?? [];
  // Poista muokattavissa olevan hyväksymisesityksen tiedostot
  await poistaMuokattavanHyvaksymisEsityksenTiedostot(
    oid,
    projektiInDB.muokattavaHyvaksymisEsitys,
    sailytetaanHyvaksymisEsitysTiedostot && !palautuspiste
  );
  // Kopioi julkaistun hyväksymisesityksen tiedostot muokattavan hyväksymisesityksen tiedostojen sijaintiin
  assertIsDefined(projektiInDB.julkaistuHyvaksymisEsitys, "julkaistun hyväksymisesityksen olemassaolo on validoitu");
  await copyJulkaistunHyvaksymisEsitysFilesToMuokattava(oid, projektiInDB.julkaistuHyvaksymisEsitys, sailytetaanHyvaksymisEsitysTiedostot);
  if (palautuspiste) {
    await palautaTiedostotPalautuspisteesta(oid, palautuspiste);
  }
  // Kopioi julkaisusta jutut muokattavaHyvaksymisEsitykseen ja aseta tila hyväksytyksi
  // – tiedostojen polkuja ei tarvitse päivittää.
  // Tiputa vastaanottajista pois sähköpostin lähetystiedot.
  const muokattavaHyvaksymisEsitys = {
    ...omit(projektiInDB.julkaistuHyvaksymisEsitys, ["hyvaksyja", "hyvaksymisPaiva", "vastaanottajat", "asianhallintaId"]),
    tila: API.HyvaksymisTila.HYVAKSYTTY,
    versio: projektiInDB.julkaistuHyvaksymisEsitys.versio,
    ...(sailytetaanHyvaksymisEsitysTiedostot ? { hyvaksymisEsitys: hyvaksymisEsitysTiedostot } : {}),
    vastaanottajat: projektiInDB.julkaistuHyvaksymisEsitys.vastaanottajat?.map((vo) => ({
      sahkoposti: vo.sahkoposti,
    })),
  };
  assertIsDefined(kayttaja.uid, "Kayttaja.uid oltava määritelty");
  await projektiDatabase.tallennaMuokattavaHyvaksymisEsitys({
    oid,
    versio,
    muokattavaHyvaksymisEsitys,
    muokkaaja: kayttaja.uid,
    poistaPalautuspiste: !!palautuspiste,
  });
  await poistaTiedostojenPalautuspiste(oid, palautuspiste);
  return oid;
}

function validate(projektiInDB: HyvaksymisEsityksenTiedot) {
  // Toiminnon tekijän on oltava projektikäyttäjä
  requirePermissionMuokkaa(projektiInDB);
  // Projektilla on oltava muokkaustilainen hyväksymisesitys
  if (projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.MUOKKAUS) {
    throw new IllegalArgumentError("Projektilla ei ole muokkaustilaista hyväksymisesitystä");
  }
  // Projektilla on oltava julkaistu hyväksymisesitys
  if (!projektiInDB.julkaistuHyvaksymisEsitys) {
    throw new IllegalArgumentError("Projektilla ei ole julkaistua hyväksymisesitystä");
  }
}

async function poistaMuokattavanHyvaksymisEsityksenTiedostot(
  oid: string,
  muokattavaHyvaksymisEsitys: MuokattavaHyvaksymisEsitys | undefined | null,
  sailytetaanHyvaksymisEsitysTiedostot: boolean
) {
  if (!muokattavaHyvaksymisEsitys) {
    return;
  }
  const tiedostot = getHyvaksymisEsityksenLadatutTiedostot(muokattavaHyvaksymisEsitys).filter(
    ({ avain }) => !sailytetaanHyvaksymisEsitysTiedostot || avain !== "hyvaksymisEsitys"
  );
  const aineistot = getHyvaksymisEsityksenAineistot(muokattavaHyvaksymisEsitys);
  await deleteFilesUnderSpecifiedVaihe(
    oid,
    MUOKATTAVA_HYVAKSYMISESITYS_PATH,
    [...tiedostot, ...aineistot],
    "hyväksymisesityksen muokkaus suljetaan"
  );
}

async function copyJulkaistunHyvaksymisEsitysFilesToMuokattava(
  oid: string,
  julkaistuHyvaksymisEsitys: JulkaistuHyvaksymisEsitys,
  sailytetaanHyvaksymisEsitysTiedostot: boolean
) {
  const tiedostot = getHyvaksymisEsityksenLadatutTiedostot(julkaistuHyvaksymisEsitys).filter(
    ({ avain }) => !sailytetaanHyvaksymisEsitysTiedostot || avain !== "hyvaksymisEsitys"
  );
  const aineistot = getHyvaksymisEsityksenAineistot(julkaistuHyvaksymisEsitys);
  await copyFilesFromVaiheToAnother(oid, JULKAISTU_HYVAKSYMISESITYS_PATH, MUOKATTAVA_HYVAKSYMISESITYS_PATH, [...tiedostot, ...aineistot]);
}
