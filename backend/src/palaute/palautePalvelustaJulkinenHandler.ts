// Contains code generated or recommended by Amazon Q
import { AnnaPalautettaPalvelustaMutationVariables } from "hassu-common/graphql/apiModel";
import { createAnnaPalautettaPalvelustaEmail } from "../email/emailTemplates";
import { emailClient } from "../email/email";
import { log } from "../logger";
import { IllegalArgumentError } from "hassu-common/error";

class PalautePalvelustaJulkinenHandler {
  async lisaaPalautePalvelusta(input: AnnaPalautettaPalvelustaMutationVariables) {
    const { palveluPalauteInput } = input;
    const { arvosana, tarkempi } = palveluPalauteInput;
    if (arvosana < 1 || arvosana > 5) {
      throw new IllegalArgumentError("arvosana on pakollinen ja sen tulee olla välillä 1–5");
    }
    if (tarkempi && tarkempi.length > 2000) {
      throw new IllegalArgumentError("tarkempi-kenttä saa olla enintään 2000 merkkiä");
    }
    try {
      const emailOptions = createAnnaPalautettaPalvelustaEmail(palveluPalauteInput);
      await emailClient.sendEmail(emailOptions);
    } catch {
      log.error("Palautteen lähetys epäonnistui", input);
    }
  }
}

export const palautePalvelustaJulkinenHandler = new PalautePalvelustaJulkinenHandler();
