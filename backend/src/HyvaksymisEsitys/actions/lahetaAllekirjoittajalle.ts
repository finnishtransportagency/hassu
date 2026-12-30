// Contains code generated or recommended by Amazon Q
import * as API from "hassu-common/graphql/apiModel";
import { JulkaistuHyvaksymisEsitys } from "../../database/model";
import { requireOmistaja, requirePermissionLuku } from "../../user/userService";
import { IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { omit } from "lodash";
import { nyt, parseDate } from "../../util/dateUtil";
import { getHyvaksymisEsityksenLadatutTiedostot } from "../getLadatutTiedostot";
import getHyvaksymisEsityksenAineistot from "../getAineistot";
import { JULKAISTU_HYVAKSYMISESITYS_PATH, MUOKATTAVA_HYVAKSYMISESITYS_PATH } from "../../tiedostot/paths";
import { deleteFilesUnderSpecifiedVaihe } from "../s3Calls/deleteFiles";
import { copyFilesFromVaiheToAnother } from "../s3Calls/copyFiles";
import { poistaTiedostojenPalautuspiste } from "../tiedostojenPalautuspiste";
import { assertIsDefined } from "../../util/assertions";
import projektiDatabase, { HyvaksymisEsityksenTiedot } from "../dynamoKutsut";
import {
  createHyvaksymisesitysAllekirjoittajalleHyvaksyttyEmail,
  createHyvaksymisesitysAllekirjoittajalleHyvaksyttyLaatijalleEmail,
} from "../../email/emailTemplates";
import { emailClient } from "../../email/email";
import { log } from "../../logger";
import { validateVaiheOnAktiivinen } from "../validateVaiheOnAktiivinen";
import { isEmailSent } from "../../email/emailUtil";
import SMTPTransport from "nodemailer/lib/smtp-transport";

export default async function lahetaHyvaksymisEsitysAllekirjoittajalle(input: API.TilaMuutosInput): Promise<string> {
  const nykyinenKayttaja = requirePermissionLuku();
  const { oid, versio } = input;
  const projektiInDB = await projektiDatabase.loadProjektiByOid(oid);
  assertIsDefined(projektiInDB, "projekti pitää olla olemassa");
  await validate(projektiInDB, versio);
  assertIsDefined(projektiInDB.muokattavaHyvaksymisEsitys, "muokattavan hyväksymisesityksen olemassaolo on validoitu");

  await poistaJulkaistunHyvaksymisEsityksenTiedostot(oid, projektiInDB.julkaistuHyvaksymisEsitys);
  await copyFilesFromVaiheToAnother(oid, MUOKATTAVA_HYVAKSYMISESITYS_PATH, JULKAISTU_HYVAKSYMISESITYS_PATH, [
    ...getHyvaksymisEsityksenLadatutTiedostot(projektiInDB.muokattavaHyvaksymisEsitys),
    ...getHyvaksymisEsityksenAineistot(projektiInDB.muokattavaHyvaksymisEsitys),
  ]);

  assertIsDefined(projektiInDB.muokattavaHyvaksymisEsitys.poistumisPaiva, "Poistumispäivä on oltava määritelty tässä vaiheessa");
  const emailOptions = createHyvaksymisesitysAllekirjoittajalleHyvaksyttyEmail(projektiInDB);
  let messageInfo: SMTPTransport.SentMessageInfo | undefined;
  if (emailOptions.to && (!Array.isArray(emailOptions.to) || emailOptions.to.length > 0)) {
    messageInfo = await emailClient.sendTurvapostiEmail(emailOptions);
  } else {
    log.error("Ilmoitukselle ei loytynyt allekirjoittajan sahkopostiosoitetta");
  }
  const allekirjoittajaVastaanottajat = projektiInDB.muokattavaHyvaksymisEsitys.allekirjoittajaVastaanottajat?.map((vastaanottaja) =>
    isEmailSent(vastaanottaja.sahkoposti, messageInfo)
      ? { ...vastaanottaja, lahetetty: nyt().format(), messageId: messageInfo?.messageId }
      : { ...vastaanottaja, lahetysvirhe: true }
  );
  const julkaistuHyvaksymisEsitys: JulkaistuHyvaksymisEsitys = {
    ...omit(projektiInDB.muokattavaHyvaksymisEsitys, ["tila", "palautusSyy"]),
    allekirjoittajaVastaanottajat,
    poistumisPaiva: projektiInDB.muokattavaHyvaksymisEsitys.poistumisPaiva,
    hyvaksymisPaiva: nyt().format(),
    hyvaksyja: nykyinenKayttaja.uid,
  };
  await projektiDatabase.tallennaJulkaistuHyvaksymisEsitysJaAsetaTilaHyvaksytyksi({ oid, versio, julkaistuHyvaksymisEsitys });
  await poistaTiedostojenPalautuspiste(oid, projektiInDB.hyvaksymisEsityksenTiedostojenPalautuspiste);

  const emailOptions2 = createHyvaksymisesitysAllekirjoittajalleHyvaksyttyLaatijalleEmail(projektiInDB);
  if (emailOptions2.to) {
    await emailClient.sendEmail(emailOptions2);
  } else {
    log.error("Ilmoitukselle ei loytynyt muokkaajan sahkopostiosoitetta");
  }
  return oid;
}

async function validate(projektiInDB: HyvaksymisEsityksenTiedot, versio: number) {
  requireOmistaja(projektiInDB, "Hyväksymisesityksen lähettämisen allekirjoittajalle voi tehdä vain projektipäällikkö");
  if (versio !== projektiInDB.versio) {
    throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
  }
  if (projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA) {
    throw new IllegalArgumentError("Projektilla ei ole hyväksymistä odottavaa hyväksymisesitystä");
  }
  if (projektiInDB.muokattavaHyvaksymisEsitys.lahetyskohde !== API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA) {
    throw new IllegalArgumentError("Hyväksymisesitys ei odota allekirjoittajan aineistolinkin hyväksyntää");
  }
  if (!projektiInDB.muokattavaHyvaksymisEsitys.poistumisPaiva) {
    throw new IllegalArgumentError("Hyväksymisesitykseltä puuttuu poistumispäivämäärä");
  }
  if (parseDate(projektiInDB.muokattavaHyvaksymisEsitys.poistumisPaiva).isBefore(nyt(), "day")) {
    throw new IllegalArgumentError("Hyväksymisesityksen poistumispäivämäärä ei voi olla menneisyydessä");
  }
  await validateVaiheOnAktiivinen(projektiInDB);
}

async function poistaJulkaistunHyvaksymisEsityksenTiedostot(
  oid: string,
  julkaistuHyvaksymisEsitys: JulkaistuHyvaksymisEsitys | undefined | null
) {
  if (!julkaistuHyvaksymisEsitys) {
    return;
  }
  const tiedostot = getHyvaksymisEsityksenLadatutTiedostot(julkaistuHyvaksymisEsitys);
  const aineistot = getHyvaksymisEsityksenAineistot(julkaistuHyvaksymisEsitys);
  await deleteFilesUnderSpecifiedVaihe(
    oid,
    JULKAISTU_HYVAKSYMISESITYS_PATH,
    [...tiedostot, ...aineistot],
    "uusi hyväksymisesitys julkaistaan"
  );
}
