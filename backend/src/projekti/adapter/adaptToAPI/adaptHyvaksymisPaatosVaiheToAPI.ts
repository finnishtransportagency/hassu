// Contains code generated or recommended by Amazon Q
import {
  DBProjekti,
  DBVaylaUser,
  Hyvaksymispaatos,
  HyvaksymisPaatosVaihe,
  PaatosVaiheJulkaisu,
  HyvaksymisPaatosVaihePDF,
  LocalizedMap,
} from "../../../database/model";
import * as API from "hassu-common/graphql/apiModel";
import { fileService } from "../../../files/fileService";
import { PathTuple } from "../../../files/ProjektiPath";
import { adaptMuokkausTila, findJulkaisuWithTila } from "../../projektiUtil";
import {
  adaptUudelleenKuulutusToAPI,
  adaptAineistoMuokkausToAPI,
  adaptAineistotToAPI,
  adaptIlmoituksenVastaanottajatToAPI,
  adaptStandardiYhteystiedotByAddingTypename,
  adaptMandatoryStandardiYhteystiedotByAddingTypename,
  adaptMandatoryYhteystiedotByAddingTypename,
  adaptVelhoToAPI,
  adaptKielitiedotByAddingTypename,
  adaptKuulutusSaamePDFtToAPI,
} from ".";
import { KaannettavaKieli } from "hassu-common/kaannettavatKielet";
import { getAsianhallintaSynchronizationStatus } from "../common/adaptAsianhallinta";

export function adaptHyvaksymisPaatosVaiheToAPI(
  kayttoOikeudet: DBVaylaUser[],
  hyvaksymisPaatosVaihe: HyvaksymisPaatosVaihe | null | undefined,
  hyvaksymisPaatos: Hyvaksymispaatos | null | undefined,
  paths: PathTuple,
  hyvaksymisPaatosVaiheJulkaisut: PaatosVaiheJulkaisu[] | null | undefined
): API.HyvaksymisPaatosVaihe | undefined {
  if (!hyvaksymisPaatosVaihe) {
    if (findJulkaisuWithTila(hyvaksymisPaatosVaiheJulkaisut, API.KuulutusJulkaisuTila.HYVAKSYTTY)) {
      return { __typename: "HyvaksymisPaatosVaihe", muokkausTila: API.MuokkausTila.LUKU };
    }
    return undefined;
  }
  const {
    aineistoNahtavilla,
    alkuperainenPaatos,
    hyvaksymisPaatos: hyvaksymisPaatosAineisto,
    kuulutusYhteystiedot,
    ilmoituksenVastaanottajat,
    uudelleenKuulutus,
    aineistoMuokkaus,
    hyvaksymisPaatosVaiheSaamePDFt,
    ...rest
  } = hyvaksymisPaatosVaihe;

  return {
    __typename: "HyvaksymisPaatosVaihe",
    ...rest,
    aineistoNahtavilla: adaptAineistotToAPI(aineistoNahtavilla, paths),
    alkuperainenPaatos: adaptAineistotToAPI(alkuperainenPaatos, paths),
    hyvaksymisPaatos: adaptAineistotToAPI(hyvaksymisPaatosAineisto, paths),
    hyvaksymisPaatosVaiheSaamePDFt: adaptKuulutusSaamePDFtToAPI(paths, hyvaksymisPaatosVaiheSaamePDFt, false),
    kuulutusYhteystiedot: adaptStandardiYhteystiedotByAddingTypename(kayttoOikeudet, kuulutusYhteystiedot),
    ilmoituksenVastaanottajat: adaptIlmoituksenVastaanottajatToAPI(ilmoituksenVastaanottajat),
    hyvaksymisPaatoksenPvm: hyvaksymisPaatos?.paatoksenPvm ?? undefined,
    hyvaksymisPaatoksenAsianumero: hyvaksymisPaatos?.asianumero ?? undefined,
    muokkausTila: adaptMuokkausTila(hyvaksymisPaatosVaihe, hyvaksymisPaatosVaiheJulkaisut),
    uudelleenKuulutus: adaptUudelleenKuulutusToAPI(uudelleenKuulutus),
    aineistoMuokkaus: adaptAineistoMuokkausToAPI(aineistoMuokkaus),
  };
}

export function adaptHyvaksymisPaatosVaiheJulkaisuToAPI(
  projekti: DBProjekti,
  hyvaksymisPaatos: Hyvaksymispaatos | null | undefined,
  julkaisut: PaatosVaiheJulkaisu[] | null | undefined,
  getPathCallback: (julkaisu: PaatosVaiheJulkaisu) => PathTuple
): API.HyvaksymisPaatosVaiheJulkaisu | undefined {
  const julkaisu =
    findJulkaisuWithTila(julkaisut, API.KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA) ??
    findJulkaisuWithTila(julkaisut, API.KuulutusJulkaisuTila.HYVAKSYTTY) ??
    findJulkaisuWithTila(julkaisut, API.KuulutusJulkaisuTila.PERUUTETTU) ??
    findJulkaisuWithTila(julkaisut, API.KuulutusJulkaisuTila.MIGROITU);

  if (!julkaisu) {
    return undefined;
  }

  const {
    id,
    aineistoNahtavilla,
    alkuperainenPaatos,
    hyvaksymisPaatos: hyvaksymisPaatosAineisto,
    ilmoituksenVastaanottajat,
    yhteystiedot,
    kuulutusYhteystiedot,
    hyvaksymisPaatosVaihePDFt,
    hyvaksymisPaatosVaiheSaamePDFt,
    kielitiedot,
    velho,
    tila,
    uudelleenKuulutus,
    aineistoMuokkaus,
    asianhallintaEventId,
    kopioituProjektista,
    projektinJakautuminen: _jakautuminen,
    projektiOid: _projektiOid,
    sortKey: _sortKey,
    ...fieldsToCopyAsIs
  } = julkaisu;

  if (tila == API.KuulutusJulkaisuTila.MIGROITU) {
    return {
      id,
      __typename: "HyvaksymisPaatosVaiheJulkaisu",
      kuulutusYhteystiedot: adaptMandatoryStandardiYhteystiedotByAddingTypename(projekti.kayttoOikeudet, kuulutusYhteystiedot),
      yhteystiedot: adaptMandatoryYhteystiedotByAddingTypename(yhteystiedot),
      tila,
      velho: adaptVelhoToAPI(velho),
    };
  }

  if (!aineistoNahtavilla) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: julkaisu.aineistoNahtavilla määrittelemättä");
  }
  if (!hyvaksymisPaatos) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: hyvaksymisPaatos puuttuu");
  }
  if (!hyvaksymisPaatos.paatoksenPvm) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: hyvaksymisPaatos.paatoksenPvm määrittelemättä");
  }
  if (!hyvaksymisPaatos.asianumero) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: hyvaksymisPaatos.asianumero määrittelemättä");
  }
  if (!ilmoituksenVastaanottajat) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: hyvaksymisPaatos.ilmoituksenVastaanottajat määrittelemättä");
  }
  if (!kielitiedot) {
    throw new Error("adaptHyvaksymisPaatosVaiheJulkaisut: hyvaksymisPaatos.kielitiedot määrittelemättä");
  }
  const paths = getPathCallback(julkaisu);
  const apiJulkaisu: API.HyvaksymisPaatosVaiheJulkaisu = {
    id,
    ...fieldsToCopyAsIs,
    __typename: "HyvaksymisPaatosVaiheJulkaisu",
    kielitiedot: adaptKielitiedotByAddingTypename(kielitiedot),
    hyvaksymisPaatosVaihePDFt: adaptHyvaksymisPaatosVaihePDFPaths(hyvaksymisPaatosVaihePDFt, paths),
    hyvaksymisPaatosVaiheSaamePDFt: adaptKuulutusSaamePDFtToAPI(paths, hyvaksymisPaatosVaiheSaamePDFt, false),
    aineistoNahtavilla: adaptAineistotToAPI(aineistoNahtavilla, paths),
    alkuperainenPaatos: adaptAineistotToAPI(alkuperainenPaatos, paths),
    hyvaksymisPaatos: adaptAineistotToAPI(hyvaksymisPaatosAineisto, paths),
    hyvaksymisPaatoksenPvm: hyvaksymisPaatos.paatoksenPvm,
    hyvaksymisPaatoksenAsianumero: hyvaksymisPaatos.asianumero,
    yhteystiedot: adaptMandatoryYhteystiedotByAddingTypename(yhteystiedot),
    kuulutusYhteystiedot: adaptMandatoryStandardiYhteystiedotByAddingTypename(projekti.kayttoOikeudet, kuulutusYhteystiedot),
    ilmoituksenVastaanottajat: adaptIlmoituksenVastaanottajatToAPI(ilmoituksenVastaanottajat),
    velho: adaptVelhoToAPI(velho),
    tila,
    uudelleenKuulutus: adaptUudelleenKuulutusToAPI(uudelleenKuulutus),
    aineistoMuokkaus: adaptAineistoMuokkausToAPI(aineistoMuokkaus),
    asianhallintaSynkronointiTila: getAsianhallintaSynchronizationStatus(
      projekti.synkronoinnit,
      asianhallintaEventId,
      !uudelleenKuulutus || uudelleenKuulutus.tiedotaKiinteistonomistajia !== false
    ),
    julkaisuOnKopio: !!kopioituProjektista,
  };
  return apiJulkaisu;
}

function adaptHyvaksymisPaatosVaihePDFPaths(
  hyvaksymisPaatosVaihePDFs: LocalizedMap<HyvaksymisPaatosVaihePDF> | undefined,
  paths: PathTuple
): API.HyvaksymisPaatosVaihePDFt | undefined {
  if (!hyvaksymisPaatosVaihePDFs) {
    return undefined;
  }

  const result: Partial<API.HyvaksymisPaatosVaihePDFt> = {};

  function getYllapitoPathForFile(filePath: string): string {
    return fileService.getYllapitoPathForProjektiFile(paths, filePath);
  }

  for (const kieli in hyvaksymisPaatosVaihePDFs) {
    const pdfs = hyvaksymisPaatosVaihePDFs[kieli as KaannettavaKieli];
    if (!pdfs) {
      throw new Error(`adaptHyvaksymisPaatosVaihePDFPaths: hyvaksymisPaatosVaihePDFs[${kieli}] määrittelemättä`);
    }
    result[kieli as KaannettavaKieli] = {
      __typename: "HyvaksymisPaatosVaihePDF",
      ilmoitusHyvaksymispaatoskuulutuksestaKunnalleToiselleViranomaisellePDFPath: getYllapitoPathForFile(
        pdfs.ilmoitusHyvaksymispaatoskuulutuksestaKunnalleToiselleViranomaisellePDFPath
      ),
      hyvaksymisKuulutusPDFPath: getYllapitoPathForFile(pdfs.hyvaksymisKuulutusPDFPath),
      hyvaksymisIlmoitusMuistuttajillePDFPath: pdfs.hyvaksymisIlmoitusMuistuttajillePDFPath
        ? getYllapitoPathForFile(pdfs.hyvaksymisIlmoitusMuistuttajillePDFPath)
        : undefined,
      hyvaksymisIlmoitusLausunnonantajillePDFPath: getYllapitoPathForFile(pdfs.hyvaksymisIlmoitusLausunnonantajillePDFPath),
      ilmoitusHyvaksymispaatoskuulutuksestaPDFPath: getYllapitoPathForFile(pdfs.ilmoitusHyvaksymispaatoskuulutuksestaPDFPath),
      hyvaksymisIlmoitusMaakuntaliitoillePDFPath: pdfs.hyvaksymisIlmoitusMaakuntaliitoillePDFPath
        ? getYllapitoPathForFile(pdfs.hyvaksymisIlmoitusMaakuntaliitoillePDFPath)
        : undefined,
    };
  }
  return { __typename: "HyvaksymisPaatosVaihePDFt", [API.Kieli.SUOMI]: result[API.Kieli.SUOMI] as API.HyvaksymisPaatosVaihePDF, ...result };
}
