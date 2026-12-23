import { describe, it } from "mocha";
import { expect } from "chai";
import * as API from "hassu-common/graphql/apiModel";
import { adaptNahtavillaoloVaiheToAPI } from "../../../../src/projekti/adapter/adaptToAPI/adaptNahtavillaoloVaiheToAPI";
import { adaptHyvaksymisPaatosVaiheToAPI } from "../../../../src/projekti/adapter/adaptToAPI/adaptHyvaksymisPaatosVaiheToAPI";

// Regression tests: when draft (vaihe) is cleared after approval, adaptToAPI functions
// must return muokkausTila: LUKU instead of undefined.

const baseJulkaisu = {
  id: 1,
  kuulutusYhteystiedot: {},
  yhteystiedot: [],
  velho: { nimi: "Nimi", tyyppi: API.ProjektiTyyppi.TIE },
};

const basePaths = { yllapito: "", public: "" } as any;
const kayttoOikeudet: any[] = [];

describe("adaptToAPI cleared draft regression", () => {
  describe("adaptNahtavillaoloVaiheToAPI", () => {
    it("returns undefined when vaihe is null and no julkaisut", () => {
      const result = adaptNahtavillaoloVaiheToAPI({} as any, null, null);
      expect(result).to.be.undefined;
    });

    it("returns muokkausTila LUKU when vaihe is null but julkaisu is HYVAKSYTTY", () => {
      const julkaisut = [{ ...baseJulkaisu, tila: API.KuulutusJulkaisuTila.HYVAKSYTTY }] as any;
      const result = adaptNahtavillaoloVaiheToAPI({} as any, null, julkaisut);
      expect(result).to.exist;
      expect(result!.muokkausTila).to.eql(API.MuokkausTila.LUKU);
    });

    it("returns aineistoNahtavilla from julkaisu when vaihe is null but julkaisu is HYVAKSYTTY", () => {
      const aineistoNahtavilla = [{ dokumenttiOid: "1", nimi: "testi.pdf", tila: API.AineistoTila.VALMIS, uuid: "uuid-1" }];
      const julkaisut = [{ ...baseJulkaisu, tila: API.KuulutusJulkaisuTila.HYVAKSYTTY, aineistoNahtavilla }] as any;
      const result = adaptNahtavillaoloVaiheToAPI({ oid: "1" } as any, null, julkaisut);
      expect(result).to.exist;
      expect(result!.aineistoNahtavilla).to.exist;
    });

    it("returns muokkausTila MIGROITU when vaihe is null and julkaisu is MIGROITU", () => {
      const julkaisut = [{ ...baseJulkaisu, tila: API.KuulutusJulkaisuTila.MIGROITU }] as any;
      const result = adaptNahtavillaoloVaiheToAPI({} as any, null, julkaisut);
      expect(result).to.exist;
      expect(result!.muokkausTila).to.eql(API.MuokkausTila.MIGROITU);
    });
  });

  describe("adaptHyvaksymisPaatosVaiheToAPI (covers hyvaksymispaatos, jatkopaatos1, jatkopaatos2)", () => {
    it("returns undefined when vaihe is null and no julkaisut", () => {
      const result = adaptHyvaksymisPaatosVaiheToAPI(kayttoOikeudet, null, null, basePaths, null);
      expect(result).to.be.undefined;
    });

    it("returns muokkausTila LUKU when vaihe is null but julkaisu is HYVAKSYTTY", () => {
      const julkaisut = [{ ...baseJulkaisu, tila: API.KuulutusJulkaisuTila.HYVAKSYTTY }] as any;
      const result = adaptHyvaksymisPaatosVaiheToAPI(kayttoOikeudet, null, null, basePaths, julkaisut);
      expect(result).to.exist;
      expect(result!.muokkausTila).to.eql(API.MuokkausTila.LUKU);
    });

    it("returns undefined when vaihe is null and julkaisu is ODOTTAA_HYVAKSYNTAA (not yet approved)", () => {
      const julkaisut = [{ ...baseJulkaisu, tila: API.KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }] as any;
      const result = adaptHyvaksymisPaatosVaiheToAPI(kayttoOikeudet, null, null, basePaths, julkaisut);
      expect(result).to.be.undefined;
    });
  });
});
