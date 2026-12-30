import { ProjektiLisatiedolla, ValidationModeState } from "../ProjektiValidationContext";
import * as Yup from "yup";
import { TestType, getAineistotNewSchema, getLadatutTiedostotNewSchema, isTestTypeBackend, isValidationModePublish } from "./common";
import { notInPastCheck, paivamaara } from "./paivamaaraSchema";
import { mapValues } from "lodash";
import { getAineistoKategoriat } from "../aineistoKategoriat";
import { ObjectShape, OptionalObjectSchema, AnyObject, TypeOfShape } from "yup/lib/object";
import { ProjektiTyyppi } from "../graphql/apiModel";

const getKunnallinenLadattuTiedostoSchema = () =>
  Yup.object().shape({
    tiedosto: Yup.string().nullable(),
    nimi: Yup.string().required(),
    uuid: Yup.string().required(),
    kunta: Yup.number().integer().required(),
  });

const getKunnallinenLadatutTiedostotSchema = () => Yup.array().of(getKunnallinenLadattuTiedostoSchema()).nullable();

export type HyvaksymisEsitysValidationContext = {
  validationMode: ValidationModeState;
  testType: TestType;
  submitVariant?: { current: "allekirjoittaja" | "traficom" | undefined };
  vaadiKaksiHyvaksymisEsitysTiedostoa?: boolean;
};

export const HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN = 2;
export const HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT = "Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa.";

// Scheman kentät on oletuksena non nullableja ja defined-tarkistus estää ettei kentän arvot voi olla määrittämättä (undefined)
// defined-kenttien validointiviestit ei pitäisi tulla käyttöliittymälle koskaan sillä kenttien arvoja ei pitäisi saada määrittämättömäksi
export const hyvaksymisEsitysSchema = Yup.object().shape({
  oid: Yup.string().required(),
  versio: Yup.number().integer().required(),
  muokattavaHyvaksymisEsitys: Yup.object()
    .shape({
      poistumisPaiva: paivamaara()
        .defined()
        .when("$validationMode", {
          is: isValidationModePublish,
          then: (schema) =>
            schema.required("Päivämäärä on pakollinen").test("not-in-past", "Päivämäärää ei voi asettaa menneisyyteen", notInPastCheck),
        }),
      kiireellinen: Yup.boolean().defined(),
      lisatiedot: Yup.string().defined(),
      laskutustiedot: Yup.object()
        .shape({
          ovtTunnus: Yup.string()
            .defined("OVT-tunnus on annettava")
            .when("$validationMode", {
              is: isValidationModePublish,
              then: (schema) => schema.required("OVT-tunnus on pakollinen"),
            }),
          verkkolaskuoperaattorinTunnus: Yup.string()
            .defined("Verkkolaskuoperaattorin välittäjätunnus on annettava")
            .when("$validationMode", {
              is: isValidationModePublish,
              then: (schema) => schema.required("Verkkolaskuoperaattorin välittäjätunnus on pakollinen"),
            }),
          viitetieto: Yup.string()
            .defined("Viitetieto on annettava")
            .when("$validationMode", {
              is: isValidationModePublish,
              then: (schema) => schema.required("Viitetieto on pakollinen"),
            }),
        })
        .when("$submitVariant", {
          is: (submitVariant: { current: string | undefined }) => submitVariant?.current === "allekirjoittaja",
          then: () => Yup.object().nullable().notRequired().default(undefined),
        }),
      kuulutuksetJaKutsu: getLadatutTiedostotNewSchema().defined(),
      hyvaksymisEsitys: getLadatutTiedostotNewSchema()
        .defined()
        .when("$validationMode", {
          is: isValidationModePublish,
          then: (schema) =>
            schema.when("$submitVariant", {
              is: (submitVariant: { current: string | undefined }) => submitVariant?.current === "traficom",
              then: (s) =>
                s.when("$vaadiKaksiHyvaksymisEsitysTiedostoa", {
                  is: true,
                  then: (files) =>
                    files
                      .required(HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT)
                      .min(HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN, HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT),
                }),
            }),
        }),
      lausunnot: getLadatutTiedostotNewSchema().defined(),
      maanomistajaluettelo: getLadatutTiedostotNewSchema().defined(),
      muuAineistoKoneelta: getLadatutTiedostotNewSchema().defined(),
      muuAineistoVelhosta: getAineistotNewSchema(false).defined(),
      vastaanottajat: Yup.array()
        .of(
          Yup.object()
            .shape({
              sahkoposti: Yup.string()
                .defined("Sähköposti on annettava")
                .when("$validationMode", {
                  is: isValidationModePublish,
                  then: (schema) =>
                    schema.when("$submitVariant", {
                      is: (submitVariant: { current: string | undefined }) => submitVariant?.current === "traficom",
                      then: (s) => s.email("Virheellinen sähköpostiosoite").required("Sähköposti on pakollinen"),
                    }),
                }),
            })
            .required()
        )
        .when(["$submitVariant", "$validationMode"], {
          is: (submitVariant: { current: string | undefined } | undefined, validationMode: ValidationModeState) =>
            !isValidationModePublish(validationMode) || submitVariant?.current === "traficom",
          then: (schema) => schema.min(1).defined(),
          otherwise: (schema) => schema.nullable().notRequired(),
        }),
      allekirjoittajaVastaanottajat: Yup.array()
        .of(
          Yup.object()
            .shape({
              sahkoposti: Yup.string()
                .defined("Sähköposti on annettava")
                .when("$validationMode", {
                  is: isValidationModePublish,
                  then: (schema) =>
                    schema.when("$submitVariant", {
                      is: (submitVariant: { current: string | undefined }) => submitVariant?.current === "allekirjoittaja",
                      then: (s) => s.email("Virheellinen sähköpostiosoite").required("Sähköposti on pakollinen"),
                    }),
                }),
            })
            .required()
        )
        .when("$submitVariant", {
          is: (submitVariant: { current: string | undefined }) => submitVariant?.current === "allekirjoittaja",
          then: (schema) => schema.min(1).required(),
          otherwise: (schema) => schema.nullable().notRequired(),
        }),
    })
    .when(
      ["$testType", "$projekti"],
      (
        [testType, projekti]: [testType: TestType, projekti: ProjektiLisatiedolla],
        schema: OptionalObjectSchema<ObjectShape, AnyObject, TypeOfShape<ObjectShape>>
      ) =>
        testType === TestType.FRONTEND
          ? Yup.object().shape({
              muistutukset: Yup.lazy((obj) => Yup.object(mapValues(obj, () => getKunnallinenLadatutTiedostotSchema().defined()))),
              suunnitelma: suunnitelmaFrontendSchema(projekti.velho.tyyppi),
            })
          : schema
    )
    .when("$testType", {
      is: isTestTypeBackend,
      then: Yup.object().shape({
        muistutukset: getKunnallinenLadatutTiedostotSchema().defined(),
        suunnitelma: getAineistotNewSchema(true).defined(),
      }),
    }),
});

function suunnitelmaFrontendSchema(projektiTyyppi: ProjektiTyyppi | null | undefined) {
  const kategorioittenSchema = getAineistoKategoriat({ projektiTyyppi, showKategorisoimattomat: true })
    .listKategoriaIds()
    .reduce<ObjectShape>((obj, id) => {
      obj[id] = getAineistotNewSchema(true).defined();
      return obj;
    }, {});
  return Yup.object().shape(kategorioittenSchema);
}
