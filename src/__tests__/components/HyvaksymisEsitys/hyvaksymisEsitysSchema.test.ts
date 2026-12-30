import { ValidationMode } from "common/ProjektiValidationContext";
import { TestType } from "common/schema/common";
import { hyvaksymisEsitysSchema } from "common/schema/hyvaksymisEsitysSchema";

describe("Hyväksymisesityksen tiedostojen validointi", () => {
  const tiedostot = [
    { uuid: "1", nimi: "ensimmainen.pdf" },
    { uuid: "2", nimi: "toinen.pdf" },
  ];

  function validate(
    testType: TestType,
    variant: "traficom" | "allekirjoittaja",
    mode: ValidationMode,
    files: typeof tiedostot,
    vaadiKaksiHyvaksymisEsitysTiedostoa = true
  ) {
    return hyvaksymisEsitysSchema.validateSyncAt(
      "muokattavaHyvaksymisEsitys.hyvaksymisEsitys",
      { muokattavaHyvaksymisEsitys: { hyvaksymisEsitys: files } },
      {
        context: {
          testType,
          submitVariant: { current: variant },
          validationMode: { current: mode },
          vaadiKaksiHyvaksymisEsitysTiedostoa,
        },
      }
    );
  }

  [TestType.FRONTEND, TestType.BACKEND].forEach((testType) => {
    it(`vaatii kaksi tiedostoa Traficom-lähetykselle (${testType})`, () => {
      expect(() => validate(testType, "traficom", ValidationMode.PUBLISH, [])).toThrow(
        "Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa."
      );
      expect(() => validate(testType, "traficom", ValidationMode.PUBLISH, tiedostot.slice(0, 1))).toThrow();
      expect(() => validate(testType, "traficom", ValidationMode.PUBLISH, tiedostot)).not.toThrow();
      expect(() => validate(testType, "traficom", ValidationMode.PUBLISH, [...tiedostot, { uuid: "3", nimi: "kolmas.pdf" }])).not.toThrow();
    });

    it(`ei vaadi tiedostoja allekirjoittajapyynnölle tai luonnokselle (${testType})`, () => {
      expect(() => validate(testType, "allekirjoittaja", ValidationMode.PUBLISH, [])).not.toThrow();
      expect(() => validate(testType, "traficom", ValidationMode.DRAFT, [])).not.toThrow();
      expect(() => validate(testType, "traficom", ValidationMode.PUBLISH, [], false)).not.toThrow();
    });
  });
});
