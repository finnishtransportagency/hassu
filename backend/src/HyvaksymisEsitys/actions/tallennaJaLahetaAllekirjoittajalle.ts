// Contains code generated or recommended by Amazon Q
import * as API from "hassu-common/graphql/apiModel";
import { MuokattavaHyvaksymisEsitys } from "../../database/model";
import { requirePermissionLuku, requirePermissionMuokkaa } from "../../user";
import { IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { hyvaksymisEsitysSchema, HyvaksymisEsitysValidationContext } from "hassu-common/schema/hyvaksymisEsitysSchema";
import { adaptHyvaksymisEsitysToSave } from "../adaptToSave/adaptHyvaksymisEsitysToSave";
import { auditLog, log } from "../../logger";
import { getHyvaksymisEsityksenPoistetutAineistot } from "../getAineistot";
import { getHyvaksymisEsityksenPoistetutTiedostot, getHyvaksymisEsityksenUudetLadatutTiedostot } from "../getLadatutTiedostot";
import { persistFile } from "../s3Calls/persistFile";
import { MUOKATTAVA_HYVAKSYMISESITYS_PATH } from "../../tiedostot/paths";
import { deleteFilesUnderSpecifiedVaihe } from "../s3Calls/deleteFiles";
import { assertIsDefined } from "../../util/assertions";
import projektiDatabase, { HyvaksymisEsityksenTiedot } from "../dynamoKutsut";
import { createHyvaksymisesitysAllekirjoittajalleEmail } from "../../email/emailTemplates";
import { emailClient } from "../../email/email";
import { ValidationMode } from "hassu-common/ProjektiValidationContext";
import { validateVaiheOnAktiivinen } from "../validateVaiheOnAktiivinen";
import { TestType } from "hassu-common/schema/common";
import { SqsClient } from "../aineistoHandling/sqsClient";
import { HyvaksymisEsitysAineistoOperation } from "../aineistoHandling/sqsEvent";
import { getAineistoKategoriat, kategorisoimattomatId } from "hassu-common/aineistoKategoriat";
import aineistoImportPending from "../aineistoImportPending";

export default async function tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle(
  input: API.TallennaHyvaksymisEsitysInput
): Promise<string> {
  const kayttaja = requirePermissionLuku();
  const { oid, versio, muokattavaHyvaksymisEsitys } = input;

  const projektiInDB = await projektiDatabase.loadProjektiByOid(oid);
  assertIsDefined(projektiInDB, "projekti pitää olla olemassa");
  await validateCurrent(projektiInDB, input);
  const newMuokattavaHyvaksymisEsitys = adaptHyvaksymisEsitysToSave(projektiInDB.muokattavaHyvaksymisEsitys, muokattavaHyvaksymisEsitys);
  validateUpcoming(newMuokattavaHyvaksymisEsitys, projektiInDB.aineistoHandledAt, projektiInDB.velho?.tyyppi);
  const poistetutTiedostot = getHyvaksymisEsityksenPoistetutTiedostot(
    projektiInDB.muokattavaHyvaksymisEsitys,
    newMuokattavaHyvaksymisEsitys
  );
  const poistetutAineistot = getHyvaksymisEsityksenPoistetutAineistot(
    projektiInDB.muokattavaHyvaksymisEsitys,
    newMuokattavaHyvaksymisEsitys
  );
  if (poistetutTiedostot.length || poistetutAineistot.length) {
    await deleteFilesUnderSpecifiedVaihe(oid, MUOKATTAVA_HYVAKSYMISESITYS_PATH, [...poistetutTiedostot, ...poistetutAineistot]);
  }
  const uudetTiedostot = getHyvaksymisEsityksenUudetLadatutTiedostot(projektiInDB.muokattavaHyvaksymisEsitys, muokattavaHyvaksymisEsitys);
  if (uudetTiedostot.length) {
    await Promise.all(
      uudetTiedostot.map((ladattuTiedosto) => persistFile({ oid, ladattuTiedosto, vaihePrefix: MUOKATTAVA_HYVAKSYMISESITYS_PATH }))
    );
  }
  const tallennettavaMuokattavaHyvaksymisEsitys = {
    ...newMuokattavaHyvaksymisEsitys,
    tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
    lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
  };
  auditLog.info("Tallenna hyväksymisesitys ja lähetä allekirjoittajalle", { oid, versio, tallennettavaMuokattavaHyvaksymisEsitys });
  assertIsDefined(kayttaja.uid, "Kayttaja.uid oltava määritelty");
  await projektiDatabase.tallennaMuokattavaHyvaksymisEsitys({
    oid,
    versio,
    muokattavaHyvaksymisEsitys: tallennettavaMuokattavaHyvaksymisEsitys,
    muokkaaja: kayttaja.uid,
  });

  await SqsClient.addEventToSqsQueue({ operation: HyvaksymisEsitysAineistoOperation.ZIP_HYV_ES_AINEISTOT, oid });

  const emailOptions = createHyvaksymisesitysAllekirjoittajalleEmail({
    ...projektiInDB,
    muokattavaHyvaksymisEsitys: { ...tallennettavaMuokattavaHyvaksymisEsitys, muokkaaja: kayttaja.uid },
  });
  if (emailOptions.to) {
    await emailClient.sendEmail(emailOptions);
  } else {
    log.error("Ilmoitukselle ei loytynyt projektipaallikon sahkopostiosoitetta");
  }
  return oid;
}

async function validateCurrent(projektiInDB: HyvaksymisEsityksenTiedot, input: API.TallennaHyvaksymisEsitysInput) {
  requirePermissionMuokkaa(projektiInDB);
  if (projektiInDB.muokattavaHyvaksymisEsitys?.tila && projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.MUOKKAUS) {
    throw new IllegalArgumentError("Projektilla ei ole muokkaustilaista hyväksymisesitystä");
  }
  if (input.versio !== projektiInDB.versio) {
    throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
  }
  const context: HyvaksymisEsitysValidationContext = {
    validationMode: { current: ValidationMode.PUBLISH },
    testType: TestType.BACKEND,
    submitVariant: { current: "allekirjoittaja" },
  };
  hyvaksymisEsitysSchema.validateSync(input, { context });
  await validateVaiheOnAktiivinen(projektiInDB);
}

function validateUpcoming(
  muokattavaHyvaksymisEsitys: MuokattavaHyvaksymisEsitys,
  aineistoHandledAt: string | undefined | null,
  projektiTyyppi: API.ProjektiTyyppi | null | undefined
) {
  if (aineistoImportPending({ muokattavaHyvaksymisEsitys, aineistoHandledAt })) {
    throw new IllegalArgumentError("Aineistojen on oltava valmiita ennen kuin hyväksymisesitys lähetetään hyväksyttäväksi.");
  }
  const kategoriaIds = getAineistoKategoriat({ projektiTyyppi, hideDeprecated: true }).listKategoriaIds();
  if (
    muokattavaHyvaksymisEsitys.suunnitelma?.some(
      (aineisto) => !aineisto.kategoriaId || aineisto.kategoriaId === kategorisoimattomatId || !kategoriaIds.includes(aineisto.kategoriaId)
    )
  ) {
    throw new IllegalArgumentError("Suunnitelma-aineistojen on oltava kategorisoituna, jotta hyväksymisesitys voidaan hyväksyä.");
  }
}
