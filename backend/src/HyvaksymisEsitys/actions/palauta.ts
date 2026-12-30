import * as API from "hassu-common/graphql/apiModel";
import { IllegalArgumentError } from "hassu-common/error";
import { requireOmistaja, requirePermissionLuku } from "../../user/userService";
import projektiDatabase, { HyvaksymisEsityksenTiedot } from "../dynamoKutsut";
import { createHyvaksymisesitysAllekirjoittajallePalautettuLaatijalleEmail } from "../../email/emailTemplates";
import { emailClient } from "../../email/email";
import { log } from "../../logger";

export default async function palautaHyvaksymisEsitys(input: API.PalautaInput): Promise<string> {
  requirePermissionLuku();
  const { oid, versio, syy } = input;
  const projektiInDB = await projektiDatabase.haeProjektinTiedotHyvaksymisEsityksesta(oid);
  validate(projektiInDB);
  await projektiDatabase.palautaHyvaksymisEsityksenTilaMuokkaukseksiJaAsetaSyy({ oid, versio, syy });

  if (projektiInDB.muokattavaHyvaksymisEsitys?.lahetyskohde === API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA) {
    const emailOptions = createHyvaksymisesitysAllekirjoittajallePalautettuLaatijalleEmail(projektiInDB, syy);
    if (emailOptions.to) {
      await emailClient.sendEmail(emailOptions);
    } else {
      log.error("Ilmoitukselle ei loytynyt muokkaajan sahkopostiosoitetta");
    }
  }
  return oid;
}

function validate(projektiInDB: HyvaksymisEsityksenTiedot) {
  // Toiminnon tekijän on oltava projektipäällikkö
  requireOmistaja(projektiInDB, "Hyväksymisesityksen palauttamisen voi tehdä vain projektipäällikkö");
  // Projektilla on oltava hyväksyntää odottava hyväksymisesitys
  if (projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA) {
    throw new IllegalArgumentError("Projektilla ei ole hyväksymistä odottavaa hyväksymisesitystä");
  }
}
