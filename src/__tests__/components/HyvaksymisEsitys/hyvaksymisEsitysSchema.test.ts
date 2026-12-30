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

[TestType.FRONTEND, TestType.BACKEND].forEach((testType) => {
  describe(`Hyväksymisesityksen Traficom-vastaanottajien validointi (${testType})`, () => {
    function validate(
      mode: ValidationMode,
      variant: "traficom" | "allekirjoittaja" | undefined,
      recipients?: { sahkoposti: string }[] | null
    ) {
      return hyvaksymisEsitysSchema.validateSyncAt(
        "muokattavaHyvaksymisEsitys.vastaanottajat",
        { muokattavaHyvaksymisEsitys: { vastaanottajat: recipients } },
        {
          context: {
            testType,
            submitVariant: { current: variant },
            validationMode: { current: mode },
          },
        }
      );
    }

    it("vaatii luonnokselle vastaanottajarivin riippumatta aiemmin valitusta lähetyskohteesta", () => {
      for (const variant of [undefined, "allekirjoittaja", "traficom"] as const) {
        expect(() => validate(ValidationMode.DRAFT, variant)).toThrow();
        expect(() => validate(ValidationMode.DRAFT, variant, [])).toThrow();
        expect(() => validate(ValidationMode.DRAFT, variant, [{ sahkoposti: "" }])).not.toThrow();
      }
    });

    it("vaatii Traficom-vastaanottajan vain Traficom-lähetykselle", () => {
      expect(() => validate(ValidationMode.PUBLISH, "allekirjoittaja")).not.toThrow();
      expect(() => validate(ValidationMode.PUBLISH, "allekirjoittaja", null)).not.toThrow();
      expect(() => validate(ValidationMode.PUBLISH, "allekirjoittaja", [])).not.toThrow();
      expect(() => validate(ValidationMode.PUBLISH, "traficom")).toThrow();
      expect(() => validate(ValidationMode.PUBLISH, "traficom", [])).toThrow();
      expect(() => validate(ValidationMode.PUBLISH, "traficom", [{ sahkoposti: "vastaanottaja@example.com" }])).not.toThrow();
    });
  });
});
