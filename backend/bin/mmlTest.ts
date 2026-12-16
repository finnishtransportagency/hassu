// Contains code generated or recommended by Amazon Q
import { SSM } from "@aws-sdk/client-ssm";
import { execSync } from "child_process";
import { MmlKiinteisto, createMmlClient } from "../src/mml/mmlClient";
import proj4 from "proj4";
import type { Geometry } from "geojson";

export type Karttarajaus = Geometry[];

proj4.defs("EPSG:3067", "+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs");
const etrs2wgs = proj4("EPSG:3067", "WGS84");
const euWestSSMClient = new SSM({ region: "eu-west-1" });

function getCallerUserId(): string {
  const result = JSON.parse(execSync("aws sts get-caller-identity", { encoding: "utf-8" }));
  return result.UserId?.split(":")[1] ?? result.UserId;
}

function sort(kiinteistot: MmlKiinteisto[] | undefined) {
  kiinteistot?.sort((a, b) => {
    if (a.kiinteistotunnus && b.kiinteistotunnus) {
      return a.kiinteistotunnus.localeCompare(b.kiinteistotunnus);
    } else if (a.kayttooikeusyksikkotunnus && b.kayttooikeusyksikkotunnus) {
      return a.kayttooikeusyksikkotunnus.localeCompare(b.kayttooikeusyksikkotunnus);
    } else {
      return 0;
    }
  });
  return kiinteistot;
}

function lataaKarttarajaus(tiedosto: string): Karttarajaus {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require("fs");
  const geojson = JSON.parse(fs.readFileSync(tiedosto, "utf-8"));
  const features = geojson.type === "FeatureCollection" ? geojson.features : [geojson];
  const muunnaKoordinaatit = (arvo: unknown): unknown => {
    if (Array.isArray(arvo) && arvo.length >= 2 && typeof arvo[0] === "number" && typeof arvo[1] === "number") {
      return etrs2wgs.forward([arvo[0], arvo[1]]);
    }
    if (Array.isArray(arvo)) {
      return arvo.map(muunnaKoordinaatit);
    }
    return arvo;
  };
  const karttarajaus: Karttarajaus = features.flatMap((feature: any) => {
    const geometry = feature.geometry ?? feature;
    if (geometry.type === "GeometryCollection") {
      return [
        {
          ...geometry,
          geometries: geometry.geometries.map((child: any) => ({
            ...child,
            coordinates: muunnaKoordinaatit(child.coordinates),
          })),
        },
      ];
    }
    if (
      geometry.type === "Polygon" ||
      geometry.type === "MultiPolygon" ||
      geometry.type === "LineString" ||
      geometry.type === "MultiLineString" ||
      geometry.type === "Point" ||
      geometry.type === "MultiPoint"
    ) {
      return [{ ...geometry, coordinates: muunnaKoordinaatit(geometry.coordinates) }];
    }
    return [];
  });
  console.log("GeoJSONin tyyppi:", geojson.type);
  console.log(
    "Rajausgeometrioiden tyypit:",
    karttarajaus.map((geometry) => geometry.type)
  );
  console.log("Rajausgeometrioiden määrä:", karttarajaus.length);
  return karttarajaus;
}

function bboxKarttarajaus(bbox: string): Karttarajaus {
  const [minLon, minLat, maxLon, maxLat] = bbox.split(",").map(Number);
  const ring = [
    [minLon, minLat],
    [maxLon, minLat],
    [maxLon, maxLat],
    [minLon, maxLat],
    [minLon, minLat],
  ];
  return [{ type: "Polygon", coordinates: [ring] }];
}

const parameterSuffix = process.argv.includes("--prod") ? "Prod" : "";
Promise.all([
  euWestSSMClient
    .getParameter({
      Name: "KtjBaseUrl" + parameterSuffix,
      WithDecryption: true,
    })
    .then((param) => {
      return { name: param.Parameter?.Name, value: param.Parameter?.Value };
    }),
  euWestSSMClient
    .getParameter({
      Name: "MmlApiKey" + parameterSuffix,
      WithDecryption: true,
    })
    .then((param) => {
      return { name: param.Parameter?.Name, value: param.Parameter?.Value };
    }),
  euWestSSMClient
    .getParameter({
      Name: "OgcBaseUrl" + parameterSuffix,
      WithDecryption: true,
    })
    .then((param) => {
      return { name: param.Parameter?.Name, value: param.Parameter?.Value };
    }),
  euWestSSMClient
    .getParameter({
      Name: "OgcApiKey" + parameterSuffix,
      WithDecryption: true,
    })
    .then((param) => {
      return { name: param.Parameter?.Name, value: param.Parameter?.Value };
    }),
  Promise.resolve({ name: "UserId", value: getCallerUserId() }),
  euWestSSMClient
    .getParameter({
      Name: "OgcApiExamples" + parameterSuffix,
      WithDecryption: true,
    })
    .then((param) => {
      return { name: param.Parameter?.Name, value: param.Parameter?.Value };
    }),
])
  .then((params) => {
    const ktjBaseUrl = params.find((p) => p.name === "KtjBaseUrl" + parameterSuffix)?.value;
    const mmlApiKey = params.find((p) => p.name === "MmlApiKey" + parameterSuffix)?.value;
    const ogcBaseUrl = params.find((p) => p.name === "OgcBaseUrl" + parameterSuffix)?.value;
    const ogcApiKey = params.find((p) => p.name === "OgcApiKey" + parameterSuffix)?.value;
    const ogcApiExamples = params.find((p) => p.name === "OgcApiExamples" + parameterSuffix)?.value;
    const uid = params.find((p) => p.name === "UserId")?.value;
    if (ktjBaseUrl && mmlApiKey && ogcBaseUrl && ogcApiKey && uid && ogcApiExamples) {
      const client = createMmlClient({ endpoint: ktjBaseUrl, apiKey: mmlApiKey, ogcEndpoint: ogcBaseUrl, ogcApiKey, ogcApiExamples });
      const debug = process.argv.includes("--debug");
      const skipYhteystiedot = process.argv.includes("--skip-yhteystiedot");
      function argAfter(flag: string): string {
        const idx = process.argv.indexOf(flag);
        return idx !== -1 ? process.argv[idx + 1] : "";
      }
      const geojsonFile = process.argv.includes("-f") ? argAfter("-f") : undefined;
      if (process.argv.includes("-y")) {
        return client.haeYhteystiedot(argAfter("-y").split(","), uid, debug);
      } else if (process.argv.includes("-t")) {
        const karttarajaus = geojsonFile ? lataaKarttarajaus(geojsonFile) : bboxKarttarajaus(argAfter("-t"));
        return client.haeTiekunnat(karttarajaus, uid, debug, skipYhteystiedot);
        //tiekunnat geojsonista, lisää karttarajaus.geojson ja käytä esim. näin:
        // npx ts-node --project backend/tsconfig.json backend/bin/mmlTest.ts --prod -t -f maanomistajarajaus.geojson --skip-yhteystiedot
      } else if (process.argv.includes("-m")) {
        const karttarajaus = geojsonFile ? lataaKarttarajaus(geojsonFile) : bboxKarttarajaus(argAfter("-m"));
        return client.haeMaaraalat(karttarajaus, uid, debug, [], skipYhteystiedot);
      } else if (geojsonFile) {
        return client.haeTiekunnat(lataaKarttarajaus(geojsonFile), uid, debug, skipYhteystiedot);
      } else if (process.argv.includes("-a")) {
        return client.haeYhteisalueet(argAfter("-a").split(","), uid, debug);
      } else {
        return client.haeLainhuutotiedot(process.argv[process.argv.length - 1].split(","), uid, debug);
      }
    }
  })
  .then((response) => console.log("response: %s \n\nitems: %d", JSON.stringify(sort(response), null, "  "), response?.length))
  .catch((e) => console.error(e));
