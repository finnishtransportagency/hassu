// Contains code generated or recommended by Amazon Q
import { SQSEvent } from "aws-lambda";
import { setupLambdaMonitoring, wrapXRayAsync } from "../aws/monitoring";
import { auditLog, log, setLogContextOid } from "../logger";
import { Karttarajaus, MmlClient, MmlKiinteisto, createMmlClient } from "./mmlClient";
import { parameters } from "../aws/parameters";
import { getVaylaUser, identifyMockUser, requirePermissionMuokkaa } from "../user/userService";
import { getDynamoDBDocumentClient } from "../aws/client";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client } from "../aws/client";
import { Readable } from "stream";
import { streamToBuffer } from "../util/streamUtil";
import proj4 from "proj4";
import {
  HaeKiinteistonOmistajatQueryVariables,
  KiinteistonOmistajat,
  OmistajahakuTila,
  Status,
  TallennaKiinteistonOmistajatMutationVariables,
  TuoKarttarajausJaTallennaKiinteistotunnuksetMutationVariables,
  TuoKarttarajausMutationVariables,
} from "hassu-common/graphql/apiModel";
import { projektiDatabase } from "../database/projektiDatabase";
import { getSQS } from "../aws/clients/getSQS";
import { uuid } from "hassu-common/util/uuid";
import { FULL_DATE_TIME_FORMAT_WITH_TZ, nyt } from "../util/dateUtil";
import { config } from "../config";
import { fileService } from "../files/fileService";
import { ProjektiPaths } from "../files/ProjektiPath";
import { IllegalArgumentError } from "hassu-common/error/IllegalArgumentError";
import { DBProjektiSlim } from "../database/model";
import { getKiinteistonomistajaTableName } from "../util/environment";
import { DBOmistaja, omistajaDatabase } from "../database/omistajaDatabase";
import { omistajaSearchService } from "../projektiSearch/omistajaSearch/omistajaSearchService";
import { adaptOmistajahakuTila } from "../projekti/adapter/adaptToAPI/adaptOmistajahakuTila";
import { createPrhClient, PrhClient } from "./prh/prh";
import { adaptOmistajaToIndex } from "../projektiSearch/omistajaSearch/kiinteistonomistajaSearchAdapter";

proj4.defs("EPSG:3067", "+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs");
const etrs2wgs = proj4("EPSG:3067", "WGS84");

async function lueKarttarajaus(oid: string): Promise<Karttarajaus> {
  const s3Key = new ProjektiPaths(oid).yllapitoFullPath + "/karttarajaus/karttarajaus.geojson";
  const { Body } = await getS3Client().send(new GetObjectCommand({ Bucket: config.yllapitoBucketName, Key: s3Key }));
  if (!(Body instanceof Readable)) throw new Error("Karttarajauksen lukeminen epäonnistui");
  const buffer = await streamToBuffer(Body);
  const geojson: unknown = JSON.parse(buffer.toString("utf-8"));
  const polygons: Karttarajaus = [];

  function transformPolygon(coordinates: unknown): number[][][] {
    if (!Array.isArray(coordinates)) throw new Error("Karttarajauksen Polygon-geometria on virheellinen");

    return coordinates.map((ring: unknown) => {
      if (!Array.isArray(ring)) throw new Error("Karttarajauksen rengas on virheellinen");

      return ring.map((position: unknown) => {
        if (!Array.isArray(position) || typeof position[0] !== "number" || typeof position[1] !== "number") {
          throw new Error("Karttarajauksen koordinaatti on virheellinen");
        }
        // Tallennettu karttarajaus on EPSG:3067; MML:n CQL2-filterin oletus on CRS84 (lon, lat).
        return etrs2wgs.forward([position[0], position[1]]);
      });
    });
  }

  function collectGeometry(geometry: unknown): void {
    if (!geometry || typeof geometry !== "object") return;

    const value = geometry as {
      type?: string;
      coordinates?: unknown;
      geometries?: unknown[];
    };

    if (value.type === "Polygon") {
      polygons.push({ type: "Polygon", coordinates: transformPolygon(value.coordinates) });
    } else if (value.type === "MultiPolygon" && Array.isArray(value.coordinates)) {
      for (const coordinates of value.coordinates) {
        polygons.push({ type: "Polygon", coordinates: transformPolygon(coordinates) });
      }
    } else if (value.type === "GeometryCollection" && Array.isArray(value.geometries)) {
      value.geometries.forEach(collectGeometry);
    }
  }

  if (!geojson || typeof geojson !== "object") {
    throw new Error("Karttarajauksen GeoJSON on virheellinen");
  }

  const root = geojson as { type?: string; features?: unknown[]; geometry?: unknown };

  if (root.type === "FeatureCollection" && Array.isArray(root.features)) {
    for (const feature of root.features) {
      if (feature && typeof feature === "object") {
        collectGeometry((feature as { geometry?: unknown }).geometry);
      }
    }
  } else if (root.type === "Feature") {
    collectGeometry(root.geometry);
  } else {
    collectGeometry(geojson);
  }

  if (polygons.length === 0) {
    throw new Error("Karttarajauksesta ei löytynyt Polygon- tai MultiPolygon-geometriaa");
  }

  return polygons;
}

export type OmistajaHakuEvent = {
  oid: string;
  uid: string;
  kiinteistotunnukset: string[];
  status?: Status | null;
};

let mmlClient: MmlClient | undefined = undefined;
let prhClient: PrhClient | undefined = undefined;

async function getMmlClient() {
  if (mmlClient === undefined) {
    const endpoint = await parameters.getKtjBaseUrl();
    const apiKey = await parameters.getMmlApiKey();
    const ogcEndpoint = await parameters.getOgcBaseUrl();
    const ogcApiKey = await parameters.getOgcApiKey();
    const ogcApiExamples = await parameters.getOgcApiExmaples();
    mmlClient = createMmlClient({ endpoint, apiKey, ogcEndpoint, ogcApiKey, ogcApiExamples });
  }
  return mmlClient;
}

async function getPrhClient() {
  if (prhClient === undefined) {
    const conf = await parameters.getPrhConfig();
    prhClient = await createPrhClient({
      endpoint: conf.endpoint,
      username: conf.username,
      password: conf.password,
    });
  }
  return prhClient;
}

const suomiFiEiTiedotettavatYritykset = [
  // Väylävirasto
  "1010547-1",
];

function isSuomifiLahetys(
  omistaja: Pick<
    DBOmistaja,
    "henkilotunnus" | "ytunnus" | "jakeluosoite" | "paikkakunta" | "postinumero" | "userCreated" | "nimi" | "kiinteistotunnus"
  >
): boolean {
  if (omistaja.ytunnus && suomiFiEiTiedotettavatYritykset.includes(omistaja.ytunnus)) {
    return false;
  }
  // UserCreated-omistajalla vaaditaan myös nimi ja kiinteistötunnus
  if (omistaja.userCreated && (!omistaja.nimi || !omistaja.kiinteistotunnus)) {
    return false;
  }
  // Kiinteistönomistaja päätyy Suomi.fi-listalle jos täydelliset osoitetiedot löytyvät
  return !!omistaja.jakeluosoite && !!omistaja.paikkakunta && !!omistaja.postinumero;
}

function getExpires() {
  // omistajien tiedot säilyvät seitsemän vuotta auditointilokia varten
  let days = 2557;
  if (!config.isPermanentEnvironment()) {
    days = 90;
  }
  return Math.round(Date.now() / 1000) + 60 * 60 * 24 * days;
}

type MapKeyInfo = {
  kiinteistotunnus?: string | null;
  kayttooikeusyksikkotunnus?: string | null;
  etunimet?: string | null;
  sukunimi?: string | null;
  nimi?: string | null;
};

function mapKey({ kiinteistotunnus, kayttooikeusyksikkotunnus, etunimet, sukunimi, nimi }: MapKeyInfo) {
  // Lainhuudossa yrityksen nimi saattaa olla kirjoitettu eri tavalla kuin yhteystiedoissa (esim. Raision Kaupunki vs. Raision kaupunki)
  return `${kiinteistotunnus}_${etunimet}_${sukunimi}_${nimi?.toLocaleLowerCase()}_${kayttooikeusyksikkotunnus}`;
}

const handlerFactory = (event: SQSEvent) => async () => {
  try {
    const client = await getMmlClient();
    for (const record of event.Records) {
      const hakuEvent: OmistajaHakuEvent = JSON.parse(record.body);
      setLogContextOid(hakuEvent.oid);
      identifyMockUser({ etunimi: "", sukunimi: "", uid: hakuEvent.uid, __typename: "NykyinenKayttaja" });
      try {
        await projektiDatabase.setOmistajahakuTiedot(
          hakuEvent.oid,
          nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
          false,
          hakuEvent.kiinteistotunnukset.length
        );
        auditLog.info("Haetaan kiinteistöjä", { kiinteistotunnukset: hakuEvent.kiinteistotunnukset });
        const kiinteistot = await client.haeLainhuutotiedot(hakuEvent.kiinteistotunnukset, hakuEvent.uid);
        auditLog.info("Haettu lainhuutotiedot kiinteistöille", { kiinteistotunnukset: hakuEvent.kiinteistotunnukset });
        const yhteystiedot = await client.haeYhteystiedot(hakuEvent.kiinteistotunnukset, hakuEvent.uid);
        auditLog.info("Haettu yhteystiedot kiinteistöille", { kiinteistotunnukset: hakuEvent.kiinteistotunnukset });
        const karttarajaus = await lueKarttarajaus(hakuEvent.oid);
        const tiekunnat = await client.haeTiekunnat(karttarajaus, hakuEvent.uid);
        auditLog.info("Haettu tiekuntatiedot karttarajauksella", { polygonCount: karttarajaus.length });
        const rantakunnat = await client.haeRantakunnat(karttarajaus, hakuEvent.uid);
        auditLog.info("Haettu rantakuntatiedot karttarajauksella", { polygonCount: karttarajaus.length });
        const yhteisalueetTunnukset = await client.haeYhteisalueet(hakuEvent.kiinteistotunnukset, hakuEvent.uid);
        auditLog.info("Haettu yhteisaluetiedot kiinteistöille", { kiinteistotunnukset: hakuEvent.kiinteistotunnukset });
        const uudetYhteisalueTunnukset = yhteisalueetTunnukset
          .map((k) => k.kiinteistotunnus)
          .filter((t): t is string => !!t && !hakuEvent.kiinteistotunnukset.includes(t));
        const [yhteisalueLainhuutotiedot, yhteisalueYhteystiedot] = uudetYhteisalueTunnukset.length
          ? await Promise.all([
              client.haeLainhuutotiedot(uudetYhteisalueTunnukset, hakuEvent.uid),
              client.haeYhteystiedot(uudetYhteisalueTunnukset, hakuEvent.uid),
            ])
          : [[], []];
        auditLog.info("Haettu yhteisalueiden omistajatiedot", { tunnukset: uudetYhteisalueTunnukset });
        const maaraalat = await client.haeMaaraalat(karttarajaus, hakuEvent.uid, undefined, hakuEvent.kiinteistotunnukset);
        auditLog.info("Haettu määräalatiedot karttarajauksella", { polygonCount: karttarajaus.length });
        let kiinteistoOmistajaCount = 0;
        kiinteistot.forEach((k) => (kiinteistoOmistajaCount = kiinteistoOmistajaCount + k.omistajat.length));
        let yhteystietoOmistajaCount = 0;
        yhteystiedot.forEach((k) => (yhteystietoOmistajaCount = yhteystietoOmistajaCount + k.omistajat.length));
        let tiekuntaOmistajaCount = 0;
        tiekunnat.forEach((k) => (tiekuntaOmistajaCount = tiekuntaOmistajaCount + k.omistajat.length));
        let rantakuntaOmistajaCount = 0;
        rantakunnat.forEach((k) => (rantakuntaOmistajaCount = rantakuntaOmistajaCount + k.omistajat.length));
        let yhteisalueOmistajaCount = 0;
        yhteisalueLainhuutotiedot.forEach((k) => (yhteisalueOmistajaCount = yhteisalueOmistajaCount + k.omistajat.length));
        let maaralaOmistajaCount = 0;
        maaraalat.forEach((k) => (maaralaOmistajaCount = maaralaOmistajaCount + k.omistajat.length));
        log.info("Vastauksena saatiin " + kiinteistot.length + " kiinteistö(ä) ja " + kiinteistoOmistajaCount + " omistaja(a)");
        log.info("Vastauksena saatiin " + yhteystiedot.length + " yhteystieto(a) ja " + yhteystietoOmistajaCount + " omistaja(a)");
        log.info("Vastauksena saatiin " + tiekunnat.length + " tiekunta(a) ja " + tiekuntaOmistajaCount + " omistaja(a)");
        log.info("Vastauksena saatiin " + rantakunnat.length + " rantakunta(a) ja " + rantakuntaOmistajaCount + " omistaja(a)");
        log.info("Vastauksena saatiin " + yhteisalueetTunnukset.length + " yhteisalue(tta) ja " + yhteisalueOmistajaCount + " omistaja(a)");
        log.info("Vastauksena saatiin " + maaraalat.length + " määräala(a) ja " + maaralaOmistajaCount + " omistaja(a)");
        await updatePRHAddress(yhteystiedot, hakuEvent.uid);
        const aiemmatOmistajat = await omistajaDatabase.haeProjektinKaytossaolevatOmistajat(hakuEvent.oid);
        const oldOmistajaMap = new Map<string, DBOmistaja>(
          aiemmatOmistajat.map<[string, DBOmistaja]>((aiempiOmistaja) => [mapKey(aiempiOmistaja), aiempiOmistaja])
        );
        const omistajaMap = new Map<string, DBOmistaja>();
        // Lainhuutotiedot saattaa palauttaa omistajan tyttönimen kun taas yhteystiedoissa on oikea sukunimi
        // Jos kiinteistöllä ei ole muita omistajia samoilla etunimillä, niin lisätään hetu yhteystietoihin tästä mäpistä
        // Jos kiinteistöllä on monta omistajaa samoilla etunimillä niin silloin ei lisätä hetua yhteystietoihin
        const omistajaMapNoLastName = new Map<string, DBOmistaja>();
        let keys: string[] = [];
        const lisatty = nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ);
        const expires = getExpires();
        yhteystiedot.push(...tiekunnat, ...rantakunnat, ...yhteisalueLainhuutotiedot, ...yhteisalueYhteystiedot, ...maaraalat);
        yhteystiedot.forEach((k) => {
          k.omistajat.forEach((o) => {
            const osoitetiedotSaatu = !!(o.yhteystiedot?.jakeluosoite || o.yhteystiedot?.postinumero || o.yhteystiedot?.paikkakunta);
            const omistaja: DBOmistaja = {
              id: uuid.v4(),
              kiinteistotunnus: k.kiinteistotunnus,
              kayttooikeusyksikkotunnus: k.kayttooikeusyksikkotunnus,
              oid: hakuEvent.oid,
              lisatty,
              etunimet: o.etunimet,
              sukunimi: o.sukunimi,
              nimi: o.nimi,
              ytunnus: o.ytunnus,
              jakeluosoite: o.yhteystiedot?.jakeluosoite,
              postinumero: o.yhteystiedot?.postinumero,
              paikkakunta: o.yhteystiedot?.paikkakunta,
              maakoodi: o.yhteystiedot?.maakoodi,
              osoitetiedotSaatu,
              kaytossa: true,
              expires,
              tiekuntaKunta: o.tiekuntaKunta,
            };
            omistaja.suomifiLahetys = isSuomifiLahetys(omistaja);
            omistajaMap.set(
              mapKey({ kiinteistotunnus: k.kiinteistotunnus, kayttooikeusyksikkotunnus: k.kayttooikeusyksikkotunnus, ...o }),
              omistaja
            );
            const key = mapKey({
              kiinteistotunnus: k.kiinteistotunnus,
              kayttooikeusyksikkotunnus: k.kayttooikeusyksikkotunnus,
              ...o,
              sukunimi: undefined,
            });
            if (keys.includes(key)) {
              omistajaMapNoLastName.delete(key);
            } else {
              keys.push(key);
              omistajaMapNoLastName.set(key, omistaja);
            }
          });
          if (k.omistajat.length === 0) {
            const omistaja: DBOmistaja = {
              id: uuid.v4(),
              kiinteistotunnus: k.kiinteistotunnus,
              oid: hakuEvent.oid,
              lisatty,
              expires,
              suomifiLahetys: false,
              kaytossa: true,
            };
            omistajaMap.set(mapKey(k), omistaja);
          }
        });
        keys = [];
        kiinteistot.forEach((k) => {
          k.omistajat.forEach((o) => {
            let key = mapKey({ kiinteistotunnus: k.kiinteistotunnus, ...o });
            let omistaja = omistajaMap.get(key);
            if (!omistaja) {
              omistaja = omistajaMapNoLastName.get(mapKey({ kiinteistotunnus: k.kiinteistotunnus, ...o, sukunimi: undefined }));
              if (omistaja) {
                key = mapKey({ ...omistaja });
              }
            }
            if (omistaja) {
              const taydennettyOmistaja: DBOmistaja = {
                ...omistaja,
                henkilotunnus: o.henkilotunnus,
                ytunnus: o.ytunnus,
              };
              // lisätään vain kerran sillä lainhuudoissa sama henkilö voi olla monta kertaa
              if (o.kuolinpvm && !taydennettyOmistaja.sukunimi?.endsWith(" (KP)")) {
                // KP = Kuolinpesä
                taydennettyOmistaja.sukunimi = (taydennettyOmistaja.sukunimi ?? "") + " (KP)";
              }
              const suomifiLahetys = isSuomifiLahetys(taydennettyOmistaja);
              // Täydennetään Suomi.fi tiedotettaville maakoodi, jollei sitä jo ole
              // Tämä tehdään, jotta exceliin ja käyttöliittymälle saadaan aina näkymään maatieto Suomi.fi-tiedotettaville.
              // Muilla tavoilla tiedotettavilla maakoodi voi jäädä null / undefined:ksi
              if (suomifiLahetys) {
                taydennettyOmistaja.maakoodi = omistaja.maakoodi ?? "FI";
              }
              taydennettyOmistaja.suomifiLahetys = suomifiLahetys;
              omistajaMap.set(key, taydennettyOmistaja);
            } else {
              keys.push(key);
            }
          });
        });
        if (keys) {
          log.info("Lainhuutotiedolle ei löytynyt yhteystietoja", { keys });
        }
        const dbOmistajat = [...omistajaMap.values()];

        // Päivitä aiemmin tallennetut osoitetiedot omistajille joilla ei tullut osoitetta MML:stä
        dbOmistajat
          .filter((omistaja) => !omistaja.suomifiLahetys)
          .forEach((omistaja) => {
            const key = mapKey(omistaja);
            const oldOmistaja = oldOmistajaMap.get(key);
            if (oldOmistaja && !omistaja.paikkakunta && !omistaja.postinumero && !omistaja.jakeluosoite) {
              // Säilytä aiemmin tallennetut osoitetiedot suomifiLahetys statuksesta riippumatta
              if (!oldOmistaja.suomifiLahetys || oldOmistaja.osoitetiedotSaatu === false) {
                omistaja.jakeluosoite = oldOmistaja.jakeluosoite;
                omistaja.paikkakunta = oldOmistaja.paikkakunta;
                omistaja.postinumero = oldOmistaja.postinumero;
                omistaja.maakoodi = oldOmistaja.maakoodi;
                omistaja.suomifiLahetys = isSuomifiLahetys(omistaja);
              }
            }
          });
        const oldUserCreated = [...oldOmistajaMap.values()].filter((o) => o.userCreated === true);
        dbOmistajat.push(...oldUserCreated);

        await omistajaDatabase.vaihdaProjektinKaytossaolevatOmistajat(hakuEvent.oid, dbOmistajat);

        dbOmistajat.forEach((o) => auditLog.info("Omistajan tiedot tallennettu", { omistajaId: o.id }));
        await projektiDatabase.setOmistajahakuTiedot(hakuEvent.oid, null, false, null, hakuEvent.status);
      } catch (e) {
        log.error("Kiinteistöjen haku epäonnistui projektilla: '" + hakuEvent.oid + "' " + e);
        await projektiDatabase.setOmistajahakuTiedot(hakuEvent.oid, null, true, null);
      }
    }
  } catch (e) {
    log.error("Kiinteistöjen haku epäonnistui: " + e);
    throw e;
  } finally {
    setLogContextOid(undefined);
    identifyMockUser(undefined);
  }
};

export function setPrhClient(prh: PrhClient | undefined) {
  prhClient = prh;
}

export function setMmlClient(mml: MmlClient | undefined) {
  mmlClient = mml;
}

export const handleEvent = async (event: SQSEvent) => {
  setupLambdaMonitoring();
  return wrapXRayAsync("handler", handlerFactory(event));
};

export const tuoKarttarajaus = async ({ oid, geoJSON }: TuoKarttarajausMutationVariables) => {
  await getProjektiAndCheckPermissions(oid);
  await tallennaKarttarajaus(oid, geoJSON);
};

async function tallennaKarttarajaus(oid: string, geoJSON: string) {
  log.info("Tuodaan karttarajaus projektille", { oid });
  const fileLocation = "karttarajaus/karttarajaus.geojson";
  await fileService.createFileToProjekti({
    oid,
    fileName: fileLocation,
    path: new ProjektiPaths(oid),
    contents: Buffer.from(geoJSON, "utf-8"),
    contentType: "application/geo+json",
  });
  log.info("Karttarajaus tuotu projektille", { oid });
}

async function getProjektiAndCheckPermissions(oid: string): Promise<DBProjektiSlim> {
  const projekti = await projektiDatabase.loadSlimProjektiByOid(oid);
  if (!projekti) {
    throw new IllegalArgumentError("Projektia ei löydy");
  }
  requirePermissionMuokkaa(projekti);
  return projekti;
}

export async function tuoKarttarajausJaTallennaKiinteistotunnukset(input: TuoKarttarajausJaTallennaKiinteistotunnuksetMutationVariables) {
  const projekti = await getProjektiAndCheckPermissions(input.oid);
  if (adaptOmistajahakuTila(projekti) === OmistajahakuTila.KAYNNISSA) {
    throw new Error("Omistajien haku on jo käynnissä");
  }
  await projektiDatabase.setOmistajahakuTiedot(
    input.oid,
    nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
    false,
    input.kiinteistotunnukset.length
  );
  await tallennaKarttarajaus(input.oid, input.geoJSON);
  const uid = getVaylaUser()?.uid as string;
  // testiympäristöissä Mikkeli (491) korvataan Testikunnalla (998) jotta saadaan testiaineisto.fi yhteystietoja
  let kiinteistotunnukset;
  if (!config.isProd()) {
    kiinteistotunnukset = input.kiinteistotunnukset.map((k) => {
      if (k.startsWith("491")) {
        return k.replace(/^491/, "998");
      }
      return k;
    });
  } else {
    kiinteistotunnukset = input.kiinteistotunnukset;
  }
  const event: OmistajaHakuEvent = { oid: input.oid, kiinteistotunnukset, uid, status: input.status };
  await getSQS().sendMessage({ MessageBody: JSON.stringify(event), QueueUrl: await parameters.getKiinteistoSQSUrl() });
  auditLog.info("Omistajien haku event lisätty", { event });
}

export async function tallennaKiinteistonOmistajat(input: TallennaKiinteistonOmistajatMutationVariables): Promise<string[]> {
  const projekti = await getProjektiAndCheckPermissions(input.oid);
  const now = nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ);
  const expires = getExpires();
  const initialOmistajat = await omistajaDatabase.haeProjektinKaytossaolevatOmistajat(projekti.oid);
  await poistaKiinteistonOmistajat(projekti.oid, initialOmistajat, input.poistettavatOmistajat);
  const sailytettavatOmistajat = await haeSailytettavatKiinteistonOmistajat(initialOmistajat, input.poistettavatOmistajat);
  const tallennettavatOmistajatInput = input.muutOmistajat.filter((omistaja) => {
    if (!omistaja.id || sailytettavatOmistajat.muutOmistajat.some((o) => o.id === omistaja.id)) {
      return true;
    }
    throw new IllegalArgumentError(`Tallennettava omistaja id:'${omistaja.id}' ei ole muutOmistajat listalla`);
  });
  const ids = [];
  for (const omistaja of tallennettavatOmistajatInput) {
    let dbOmistaja: DBOmistaja | undefined;
    if (omistaja.id) {
      dbOmistaja = sailytettavatOmistajat.muutOmistajat.find((o) => o.id === omistaja.id);
      if (!dbOmistaja) {
        throw new Error("Omistajaa " + omistaja.id + " ei löydy");
      }
      dbOmistaja.paivitetty = now;
      auditLog.info("Päivitetään omistajan tiedot", { omistajaId: dbOmistaja.id });
    } else {
      dbOmistaja = {
        id: uuid.v4(),
        kiinteistotunnus: omistaja.kiinteistotunnus,
        oid: input.oid,
        lisatty: now,
        nimi: omistaja.nimi,
        suomifiLahetys: false,
        kaytossa: true,
        userCreated: true,
        expires,
      };
      auditLog.info("Lisätään omistajan tiedot", { omistajaId: dbOmistaja.id });
    }
    dbOmistaja.jakeluosoite = omistaja.jakeluosoite;
    dbOmistaja.postinumero = omistaja.postinumero;
    dbOmistaja.paikkakunta = omistaja.paikkakunta;
    dbOmistaja.maakoodi = omistaja.maakoodi;

    // Päivitetään suomifiLahetys arvo osoitetietojen perusteella
    dbOmistaja.suomifiLahetys = isSuomifiLahetys(dbOmistaja);

    if (dbOmistaja.userCreated) {
      dbOmistaja.nimi = omistaja.nimi;
      dbOmistaja.kiinteistotunnus = omistaja.kiinteistotunnus;
      ids.push(dbOmistaja.id);
    }
    await getDynamoDBDocumentClient().send(new PutCommand({ TableName: getKiinteistonomistajaTableName(), Item: dbOmistaja }));
  }

  // Handle address edits for suomifi owners with osoitetiedotSaatu === false or userCreated
  if (input.suomifiOmistajat) {
    for (const omistaja of input.suomifiOmistajat) {
      if (!omistaja.id) continue;
      const dbOmistaja = sailytettavatOmistajat.omistajat.find((o) => o.id === omistaja.id);
      if (!dbOmistaja) {
        throw new IllegalArgumentError(`Suomifi-omistajaa id:'${omistaja.id}' ei löydy`);
      }
      if (dbOmistaja.osoitetiedotSaatu && !dbOmistaja.userCreated) {
        throw new IllegalArgumentError(`Suomifi-omistajan id:'${omistaja.id}' osoitetietoja ei voi muokata`);
      }
      dbOmistaja.jakeluosoite = omistaja.jakeluosoite;
      dbOmistaja.postinumero = omistaja.postinumero;
      dbOmistaja.paikkakunta = omistaja.paikkakunta;
      dbOmistaja.maakoodi = omistaja.maakoodi;
      if (dbOmistaja.userCreated) {
        dbOmistaja.nimi = omistaja.nimi;
        dbOmistaja.kiinteistotunnus = omistaja.kiinteistotunnus;
      }
      dbOmistaja.suomifiLahetys = isSuomifiLahetys(dbOmistaja);
      dbOmistaja.paivitetty = now;
      auditLog.info("Päivitetään suomifi-omistajan osoitetiedot", { omistajaId: dbOmistaja.id });
      await getDynamoDBDocumentClient().send(new PutCommand({ TableName: getKiinteistonomistajaTableName(), Item: dbOmistaja }));
    }
  }

  return ids;
}

async function poistaKiinteistonOmistajat(oid: string, initialOmistajat: DBOmistaja[], poistettavatOmistajat: string[]) {
  poistettavatOmistajat.forEach((poistettavaId) => {
    const idFound = initialOmistajat.some((omistaja) => omistaja.id === poistettavaId);
    if (!idFound) {
      throw new IllegalArgumentError(`Poistettavaa omistajaa id: '${poistettavaId}' ei löytynyt`);
    }
  });
  await Promise.all(
    poistettavatOmistajat.map(async (id) => {
      auditLog.info("Poistetaan omistaja", { omistajaId: id });
      await omistajaDatabase.poistaOmistajaKaytosta(oid, id);
    })
  );
}

async function haeSailytettavatKiinteistonOmistajat(
  initialOmistajat: DBOmistaja[],
  poistettavatOmistajat: string[]
): Promise<{ omistajat: DBOmistaja[]; muutOmistajat: DBOmistaja[] }> {
  const sailytettavat = initialOmistajat
    .filter((omistaja) => !poistettavatOmistajat.includes(omistaja.id))
    .map((omistaja) => {
      // Backfill osoitetiedotSaatu for old records where the field is undefined
      if (omistaja.osoitetiedotSaatu === undefined) {
        // suomifi-listalla olevilla osoitetiedotSaatu = true, muilla false
        return { ...omistaja, osoitetiedotSaatu: !!omistaja.suomifiLahetys };
      }
      return omistaja;
    });

  return sailytettavat.reduce<{
    omistajat: DBOmistaja[];
    muutOmistajat: DBOmistaja[];
  }>(
    (jaotellutOmistajat, omistaja) => {
      if (omistaja.suomifiLahetys) {
        jaotellutOmistajat.omistajat.push(omistaja);
      } else {
        jaotellutOmistajat.muutOmistajat.push(omistaja);
      }
      return jaotellutOmistajat;
    },
    { omistajat: [], muutOmistajat: [] }
  );
}

export async function haeKiinteistonOmistajat(variables: HaeKiinteistonOmistajatQueryVariables): Promise<KiinteistonOmistajat> {
  await getProjektiAndCheckPermissions(variables.oid);
  log.info("Haetaan kiinteistönomistajatiedot", variables);
  let kiinteistonOmistajatResponse: KiinteistonOmistajat;
  if (variables.query) {
    kiinteistonOmistajatResponse = await omistajaSearchService.searchOmistajat(variables);
  } else {
    const omistajatKaytossa = (await omistajaDatabase.haeProjektinKaytossaolevatOmistajat(variables.oid))
      .sort((a, b) => (a.kiinteistotunnus ?? "").localeCompare(b.kiinteistotunnus ?? ""))
      .filter((o) => o.suomifiLahetys === !variables.muutOmistajat)
      .filter((o) => {
        if (variables.onlyUserCreated) {
          return o.userCreated === true;
        } else if (variables.filterUserCreated) {
          return !o.userCreated;
        } else {
          return true;
        }
      });
    const omistajat = omistajatKaytossa.slice(variables.from ?? 0, (variables.from ?? 0) + (variables.size ?? 25));
    kiinteistonOmistajatResponse = {
      __typename: "KiinteistonOmistajat",
      hakutulosMaara: omistajatKaytossa.length,
      omistajat: omistajat.map((o) => {
        return { ...adaptOmistajaToIndex(o), id: o.id, __typename: "Omistaja" };
      }),
    };
  }
  kiinteistonOmistajatResponse.omistajat.forEach((o) => auditLog.info("Näytetään omistajan tiedot", { omistajaId: o.id }));
  return kiinteistonOmistajatResponse;
}

async function updatePRHAddress(yhteystiedot: MmlKiinteisto[], uid: string) {
  const client = await getPrhClient();
  const omistajat = yhteystiedot.flatMap((k) => k.omistajat).filter((o) => o.ytunnus);
  const ytunnus = [...new Set(omistajat.map((o) => o.ytunnus!)).values()];
  const resp = await client.haeYritykset(ytunnus, uid);
  log.info("Vastauksena saatiin " + resp.length + " yritys(tä)");
  resp.forEach((prhOmistaja) => {
    omistajat
      .filter((o) => o.ytunnus === prhOmistaja.ytunnus && prhOmistaja.ytunnus !== undefined)
      .forEach((o) => {
        o.nimi = prhOmistaja.nimi ?? o.nimi;
        if (prhOmistaja.yhteystiedot) {
          o.yhteystiedot = {
            postinumero: prhOmistaja.yhteystiedot.postinumero,
            jakeluosoite: prhOmistaja.yhteystiedot.jakeluosoite,
            paikkakunta: prhOmistaja.yhteystiedot.paikkakunta,
            maakoodi: prhOmistaja.yhteystiedot.maakoodi,
          };
        }
      });
  });
}
