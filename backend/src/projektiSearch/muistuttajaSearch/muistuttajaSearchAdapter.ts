// Contains code generated or recommended by Amazon Q
import { getLocalizedCountryName } from "hassu-common/getLocalizedCountryName";
import * as API from "hassu-common/graphql/apiModel";
import { DBMuistuttaja } from "../../database/muistuttajaDatabase";
import { log } from "../../logger";

export type MuistuttajaDocument = Pick<
  DBMuistuttaja,
  | "lahiosoite"
  | "nimi"
  | "postinumero"
  | "postitoimipaikka"
  | "maakoodi"
  | "lisatty"
  | "tiedotustapa"
  | "oid"
  | "tiedotusosoite"
  | "paivitetty"
  | "suomifiLahetys"
  | "sahkoposti"
  | "kaytossa"
  | "kiinteistotunnus"
  | "userCreated"
> & {
  maa: string | null;
  hasTunnus: boolean;
  viimeisinLahetysaika: string | null;
  viimeisinTila: API.TiedotettavanLahetyksenTila | null;
  viimeisinLahetysTapa: API.LahetysTapa | null;
};

export function adaptMuistuttajaToIndex({
  etunimi,
  lahiosoite,
  nimi,
  postinumero,
  postitoimipaikka,
  maakoodi,
  sukunimi,
  lisatty,
  tiedotustapa,
  oid,
  paivitetty,
  sahkoposti,
  suomifiLahetys,
  kaytossa,
  lahetykset,
  henkilotunnus,
  kiinteistotunnus,
  userCreated,
}: DBMuistuttaja): MuistuttajaDocument {
  const viimeisinLahetys = lahetykset?.sort((a, b) => b.lahetysaika.localeCompare(a.lahetysaika))[0];
  return {
    lahiosoite,
    nimi: nimi ? nimi : [etunimi, sukunimi].filter((n) => !!n).join(" "),
    postinumero,
    postitoimipaikka,
    maa: maakoodi ? getLocalizedCountryName("fi", maakoodi) : null,
    maakoodi,
    lisatty,
    tiedotustapa,
    oid,
    paivitetty,
    sahkoposti,
    suomifiLahetys,
    kaytossa,
    userCreated,
    hasTunnus: !!henkilotunnus,
    viimeisinLahetysaika: viimeisinLahetys?.lahetysaika ?? null,
    viimeisinTila: viimeisinLahetys?.tila ?? null,
    viimeisinLahetysTapa: viimeisinLahetys?.lahetysTapa ?? null,
    kiinteistotunnus,
  };
}

export function adaptDBMuistuttajaToApi(m: DBMuistuttaja): API.Muistuttaja {
  const viimeisinLahetys = m.lahetykset?.sort((a, b) => b.lahetysaika.localeCompare(a.lahetysaika))[0];
  return {
    __typename: "Muistuttaja",
    id: m.id,
    jakeluosoite: m.lahiosoite,
    nimi: m.nimi ? m.nimi : [m.etunimi, m.sukunimi].filter((n) => !!n).join(" ") || undefined,
    postinumero: m.postinumero,
    paikkakunta: m.postitoimipaikka,
    maa: m.maakoodi ? getLocalizedCountryName("fi", m.maakoodi) : undefined,
    maakoodi: m.maakoodi,
    lisatty: m.lisatty,
    tiedotustapa: m.tiedotustapa,
    paivitetty: m.paivitetty,
    sahkoposti: m.sahkoposti,
    hasTunnus: !!m.henkilotunnus,
    viimeisinLahetysaika: viimeisinLahetys?.lahetysaika ?? null,
    viimeisinTila: viimeisinLahetys?.tila ?? null,
    viimeisinLahetysTapa: viimeisinLahetys?.lahetysTapa ?? null,
    kiinteistotunnus: m.kiinteistotunnus,
    userCreated: m.userCreated,
  };
}

export function adaptSearchResultsToMuistuttajaDocuments(results: any): DBMuistuttaja[] {
  if ((results.status && results.status >= 400) || !results.hits?.hits) {
    return [];
  }
  return results.hits.hits.map((hit: any) => {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    return { ...hit._source, oid: hit._id } as DBMuistuttaja;
  });
}

export function adaptSearchResultsToApiMuistuttaja(results: any): API.Muistuttaja[] {
  // jos indeksiä ei löydy tulee 404 virhe, käsitellään se samoin kuin ei löytyisi mitään
  if (results.status && results.status >= 400 && results.status !== 404) {
    log.error(results);
    throw new Error("Muistuttajahaussa tapahtui virhe");
  }
  return results.hits?.hits?.map(mapHitToApiMuistuttaja) ?? [];
}

export type MuistuttajaDocumentHit = {
  _id: DBMuistuttaja["id"];
  _source: MuistuttajaDocument;
};

function mapHitToApiMuistuttaja(hit: MuistuttajaDocumentHit) {
  const dokumentti: API.Muistuttaja = {
    __typename: "Muistuttaja",
    id: hit._id,
    jakeluosoite: hit._source.lahiosoite,
    nimi: hit._source.nimi,
    postinumero: hit._source.postinumero,
    paikkakunta: hit._source.postitoimipaikka,
    maa: hit._source.maa,
    maakoodi: hit._source.maakoodi,
    lisatty: hit._source.lisatty,
    tiedotustapa: hit._source.tiedotustapa,
    paivitetty: hit._source.paivitetty,
    sahkoposti: hit._source.sahkoposti,
    hasTunnus: hit._source.hasTunnus,
    viimeisinLahetysaika: hit._source.viimeisinLahetysaika,
    viimeisinTila: hit._source.viimeisinTila,
    viimeisinLahetysTapa: hit._source.viimeisinLahetysTapa,
    kiinteistotunnus: hit._source.kiinteistotunnus,
    userCreated: hit._source.userCreated,
  };
  return dokumentti;
}
