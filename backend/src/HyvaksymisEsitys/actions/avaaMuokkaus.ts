import * as API from "hassu-common/graphql/apiModel";
import { IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { requirePermissionLuku, requirePermissionMuokkaa } from "../../user";
import projektiDatabase, { HyvaksymisEsityksenTiedot } from "../dynamoKutsut";
import { validateVaiheOnAktiivinen } from "../validateVaiheOnAktiivinen";
import { assertIsDefined } from "../../util/assertions";
import { luoTiedostojenPalautuspiste, poistaTiedostojenPalautuspiste } from "../tiedostojenPalautuspiste";

/**
 * Asettaa muokattavan hyväksymisesityksen muokkaus-tilaan
 *
 * @param input input
 * @param input.oid Projektin oid
 * @param input.versio Projektin oletettu versio
 * @returns annettu oid
 */
export default async function avaaHyvaksymisEsityksenMuokkaus(input: API.TilaMuutosInput): Promise<string> {
  requirePermissionLuku();
  const { oid, versio } = input;
  const projektiInDB = await projektiDatabase.loadProjektiByOid(oid);
  assertIsDefined(projektiInDB);
  await validate(projektiInDB);
  if (versio !== projektiInDB.versio) {
    throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
  }
  const palautuspiste =
    projektiInDB.julkaistuHyvaksymisEsitys?.lahetyskohde === API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA
      ? await luoTiedostojenPalautuspiste(oid, projektiInDB.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys ?? [])
      : undefined;
  try {
    await projektiDatabase.muutaMuokattavanHyvaksymisEsityksenTilaa({
      oid,
      versio,
      uusiTila: API.HyvaksymisTila.MUOKKAUS,
      palautuspiste,
    });
  } catch (error) {
    await poistaTiedostojenPalautuspiste(oid, palautuspiste);
    throw error;
  }
  return oid;
}

async function validate(projektiInDB: HyvaksymisEsityksenTiedot) {
  // Toiminnon tekijän on oltava projektikäyttäjä
  requirePermissionMuokkaa(projektiInDB);
  // Projektilla on oltava julkaistu hyväksymisesitys
  if (!projektiInDB.julkaistuHyvaksymisEsitys) {
    throw new IllegalArgumentError("Projektilla ei ole julkaistua hyväksymisesitystä");
  }
  // Projektin tulee olla lukutilassa, jotta muokkauksen voi avata
  if (projektiInDB.muokattavaHyvaksymisEsitys?.tila !== API.HyvaksymisTila.HYVAKSYTTY) {
    throw new IllegalArgumentError("Projektin tulee olla lukutilassa, jotta muokkauksen voi avata.");
  }
  await validateVaiheOnAktiivinen(projektiInDB);
}
