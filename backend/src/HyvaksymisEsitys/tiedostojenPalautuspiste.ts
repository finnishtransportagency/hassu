import { uuid } from "hassu-common/util/uuid";
import { HyvaksymisEsityksenTiedostojenPalautuspiste, LadattuTiedostoNew } from "../database/model";
import { log } from "../logger";
import { MUOKATTAVA_HYVAKSYMISESITYS_PATH } from "../tiedostot/paths";
import { copyFilesFromVaiheToAnother } from "./s3Calls/copyFiles";
import { deleteFilesUnderSpecifiedVaihe } from "./s3Calls/deleteFiles";

function tiedostopolut(tiedostot: LadattuTiedostoNew[]) {
  return tiedostot.map(({ nimi }) => ({ nimi, avain: "hyvaksymisEsitys" }));
}

export async function luoTiedostojenPalautuspiste(
  oid: string,
  tiedostot: LadattuTiedostoNew[]
): Promise<HyvaksymisEsityksenTiedostojenPalautuspiste> {
  const palautuspiste = { polku: `hyvaksymisesityksen_palautuspisteet/${uuid.v4()}`, tiedostot };
  try {
    for (const tiedosto of tiedostopolut(tiedostot)) {
      await copyFilesFromVaiheToAnother(oid, MUOKATTAVA_HYVAKSYMISESITYS_PATH, palautuspiste.polku, [tiedosto]);
    }
    return palautuspiste;
  } catch (error) {
    await poistaTiedostojenPalautuspiste(oid, palautuspiste);
    throw error;
  }
}

export async function palautaTiedostotPalautuspisteesta(oid: string, palautuspiste: HyvaksymisEsityksenTiedostojenPalautuspiste) {
  await copyFilesFromVaiheToAnother(oid, palautuspiste.polku, MUOKATTAVA_HYVAKSYMISESITYS_PATH, tiedostopolut(palautuspiste.tiedostot));
}

export async function poistaTiedostojenPalautuspiste(
  oid: string,
  palautuspiste: HyvaksymisEsityksenTiedostojenPalautuspiste | null | undefined
) {
  if (!palautuspiste) {
    return;
  }
  try {
    await deleteFilesUnderSpecifiedVaihe(
      oid,
      palautuspiste.polku,
      tiedostopolut(palautuspiste.tiedostot),
      "palautuspistettä ei enää tarvita"
    );
  } catch (error) {
    log.error("Hyväksymisesityksen tiedostojen palautuspisteen poistaminen epäonnistui", { oid, polku: palautuspiste.polku, error });
  }
}
