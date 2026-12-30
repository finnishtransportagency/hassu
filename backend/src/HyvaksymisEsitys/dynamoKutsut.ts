import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { config } from "../config";
import {
  DBEnnakkoNeuvottelu,
  DBEnnakkoNeuvotteluJulkaisu,
  DBProjekti,
  HyvaksymisEsityksenTiedostojenPalautuspiste,
  JulkaistuHyvaksymisEsitys,
  MuokattavaHyvaksymisEsitys,
  SahkopostiVastaanottaja,
} from "../database/model";
import { ProjektiDatabase } from "../database/projektiDatabase";
import { getDynamoDBDocumentClient } from "../aws/client";
import { log } from "../logger";
import { FULL_DATE_TIME_FORMAT_WITH_TZ, nyt } from "../util/dateUtil";
import * as API from "hassu-common/graphql/apiModel";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { NotFoundError, SimultaneousUpdateError } from "hassu-common/error";
import { nahtavillaoloVaiheJulkaisuDatabase } from "../database/nahtavillaoloVaiheJulkaisuDatabase";
import { projektiEntityDatabase } from "../database/projektiEntityDatabase";
import { groupProjektiEntitiesByType } from "../database/groupProjektiEntitiesByType";

export type HyvaksymisEsityksenTiedot = Pick<
  DBProjekti,
  | "oid"
  | "versio"
  | "salt"
  | "kayttoOikeudet"
  | "muokattavaHyvaksymisEsitys"
  | "julkaistuHyvaksymisEsitys"
  | "hyvaksymisEsityksenTiedostojenPalautuspiste"
  | "hyvaksymisPaatosVaihe"
  | "aineistoHandledAt"
  | "velho"
  | "asianhallinta"
  | "hyvEsAineistoPaketti"
  | "euRahoitus"
>;

export type ProjektiTiedostoineen = Pick<
  DBProjekti,
  | "oid"
  | "versio"
  | "salt"
  | "kielitiedot"
  | "kayttoOikeudet"
  | "velho"
  | "aloitusKuulutusJulkaisut"
  | "vuorovaikutusKierrosJulkaisut"
  | "nahtavillaoloVaiheJulkaisut"
  | "muokattavaHyvaksymisEsitys"
  | "julkaistuHyvaksymisEsitys"
  | "aineistoHandledAt"
  | "hyvEsAineistoPaketti"
  | "ennakkoNeuvottelu"
  | "ennakkoNeuvotteluJulkaisu"
  | "ennakkoNeuvotteluAineistoPaketti"
  | "asianhallinta"
  | "euRahoitus"
  | "hyvaksymisPaatosVaihe"
  | "hyvaksymisPaatosVaiheJulkaisut"
  | "jatkoPaatos1Vaihe"
  | "jatkoPaatos1VaiheJulkaisut"
  | "jatkoPaatos2Vaihe"
  | "jatkoPaatos2VaiheJulkaisut"
>;

class HyvaksymisEsityksenDynamoKutsut extends ProjektiDatabase {
  private static async sendUpdateCommandToDynamoDB(params: UpdateCommand): Promise<void> {
    if (log.isLevelEnabled("debug")) {
      log.debug("Updating projekti to Hassu with params", { params });
    }
    try {
      const dynamoDBDocumentClient = getDynamoDBDocumentClient();
      await dynamoDBDocumentClient.send(params);
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) {
        throw new SimultaneousUpdateError("Projektia on päivitetty tietokannassa. Lataa projekti uudelleen.");
      }
      log.error(e instanceof Error ? e.message : String(e), { params });
      throw e;
    }
  }

  // TODO: hae hyväksymisPaatosVaiheesta vain id, koska meitä kiinnostaa vain, onko se olemassa vai ei

  async haeProjektinTiedotHyvaksymisEsityksesta(oid: string): Promise<HyvaksymisEsityksenTiedot> {
    const params = new GetCommand({
      TableName: this.projektiTableName,
      Key: { oid },
      ConsistentRead: true,
      ProjectionExpression:
        "oid, versio, salt, kayttoOikeudet, muokattavaHyvaksymisEsitys, julkaistuHyvaksymisEsitys, hyvaksymisEsityksenTiedostojenPalautuspiste, hyvaksymisPaatosVaihe, aineistoHandledAt, velho, asianhallinta, hyvEsAineistoPaketti, euRahoitus",
    });

    try {
      const dynamoDBDocumentClient = getDynamoDBDocumentClient();
      const data = await dynamoDBDocumentClient.send(params);
      if (!data.Item) {
        log.error("Yritettiin hakea projektin tietoja, mutta ei onnistuttu", { params });
        throw new Error();
      }
      const projekti = data.Item as HyvaksymisEsityksenTiedot;
      return projekti;
    } catch (e) {
      log.error(e instanceof Error ? e.message : String(e), { params });
      throw e;
    }
  }

  async haeHyvaksymisEsityksenTiedostoTiedot(oid: string): Promise<ProjektiTiedostoineen> {
    const params = new GetCommand({
      TableName: this.projektiTableName,
      Key: { oid },
      ConsistentRead: true,
      ProjectionExpression:
        "oid, " +
        "versio, " +
        "salt, " +
        "kielitiedot, " +
        "kayttoOikeudet, " +
        "asianhallinta, " +
        "euRahoitus, " +
        "velho, " +
        "aloitusKuulutusJulkaisut, " +
        "vuorovaikutusKierrosJulkaisut, " +
        "muokattavaHyvaksymisEsitys, " +
        "julkaistuHyvaksymisEsitys, " +
        "aineistoHandledAt, " +
        "hyvEsAineistoPaketti, " +
        "hyvaksymisPaatosVaihe, " +
        "jatkoPaatos1Vaihe, " +
        "jatkoPaatos2Vaihe",
    });

    try {
      const dynamoDBDocumentClient = getDynamoDBDocumentClient();
      const data = await dynamoDBDocumentClient.send(params);
      if (!data.Item) {
        log.error(`Projektia oid:lla ${oid} ei löydy`);
        throw new NotFoundError(`Projektia oid:lla ${oid} ei löydy`);
      }
      const projekti = data.Item as ProjektiTiedostoineen;
      projekti.nahtavillaoloVaiheJulkaisut = await nahtavillaoloVaiheJulkaisuDatabase.getAllForProjekti(oid, true);
      const entities = await projektiEntityDatabase.getAllForProjekti(oid, true);
      const entitiesByType = groupProjektiEntitiesByType(entities);
      projekti.hyvaksymisPaatosVaiheJulkaisut = entitiesByType.hyvaksymisPaatosVaiheJulkaisut;
      projekti.jatkoPaatos1VaiheJulkaisut = entitiesByType.jatkoPaatos1VaiheJulkaisut;
      projekti.jatkoPaatos2VaiheJulkaisut = entitiesByType.jatkoPaatos2VaiheJulkaisut;

      return projekti;
    } catch (e) {
      log.error(e instanceof Error ? e.message : String(e), { params });
      throw e;
    }
  }

  async tallennaJulkaistuHyvaksymisEsitysJaAsetaTilaHyvaksytyksi(input: {
    oid: string;
    versio: number;
    julkaistuHyvaksymisEsitys: JulkaistuHyvaksymisEsitys;
  }): Promise<number> {
    const { oid, versio, julkaistuHyvaksymisEsitys } = input;
    const nextVersion = versio + 1;
    const params = new UpdateCommand({
      TableName: this.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression:
        "SET " +
        "#versio = :versio, " +
        "#julkaistuHyvaksymisEsitys = :julkaistuHyvaksymisEsitys, " +
        "#muokattavaHyvaksymisEsitys.#tila = :hyvaksytty, " +
        "#muokattavaHyvaksymisEsitys.#palautusSyy = :palautusSyy, " +
        "#paivitetty = :paivitetty REMOVE #palautuspiste",
      ExpressionAttributeNames: {
        "#versio": "versio",
        "#julkaistuHyvaksymisEsitys": "julkaistuHyvaksymisEsitys",
        "#muokattavaHyvaksymisEsitys": "muokattavaHyvaksymisEsitys",
        "#tila": "tila",
        "#paivitetty": "paivitetty",
        "#palautusSyy": "palautusSyy",
        "#palautuspiste": "hyvaksymisEsityksenTiedostojenPalautuspiste",
      },
      ExpressionAttributeValues: {
        ":versio": nextVersion,
        ":julkaistuHyvaksymisEsitys": julkaistuHyvaksymisEsitys,
        ":paivitetty": nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
        ":versioFromInput": versio,
        ":hyvaksytty": API.HyvaksymisTila.HYVAKSYTTY,
        ":palautusSyy": null,
      },
      ConditionExpression: "(attribute_not_exists(#versio) OR #versio = :versioFromInput)",
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
    return nextVersion;
  }

  async setLock(oid: string): Promise<void> {
    const params = new UpdateCommand({
      TableName: this.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression: "SET " + "#lockedUntil = :lockedUntil",
      ExpressionAttributeNames: {
        "#lockedUntil": "lockedUntil",
      },
      ExpressionAttributeValues: {
        ":lockedUntil": nyt().add(29, "seconds").unix(),
      },
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
  }

  async releaseLock(oid: string): Promise<void> {
    const params = new UpdateCommand({
      TableName: this.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression: "SET " + "#lockedUntil = :lockedUntil",
      ExpressionAttributeNames: {
        "#lockedUntil": "lockedUntil",
      },
      ExpressionAttributeValues: {
        ":lockedUntil": null,
      },
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
  }

  async muutaMuokattavanHyvaksymisEsityksenTilaa(input: {
    oid: string;
    versio: number;
    uusiTila: API.HyvaksymisTila;
    palautuspiste?: HyvaksymisEsityksenTiedostojenPalautuspiste;
  }): Promise<number> {
    const { oid, versio, uusiTila, palautuspiste } = input;
    const nextVersion = versio + 1;
    const params = new UpdateCommand({
      TableName: config.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression:
        "SET " +
        "#versio = :versio, " +
        "#muokattavaHyvaksymisEsitys.#tila = :uusiTila, " +
        "#paivitetty = :paivitetty" +
        (palautuspiste ? ", #palautuspiste = :palautuspiste" : ""),
      ExpressionAttributeNames: {
        "#versio": "versio",
        "#muokattavaHyvaksymisEsitys": "muokattavaHyvaksymisEsitys",
        "#tila": "tila",
        "#paivitetty": "paivitetty",
        ...(palautuspiste ? { "#palautuspiste": "hyvaksymisEsityksenTiedostojenPalautuspiste" } : {}),
      },
      ExpressionAttributeValues: {
        ":versio": nextVersion,
        ":uusiTila": uusiTila,
        ":paivitetty": nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
        ":versioFromInput": versio,
        ...(palautuspiste ? { ":palautuspiste": palautuspiste } : {}),
      },
      ConditionExpression: "(attribute_not_exists(#versio) OR #versio = :versioFromInput)",
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
    return nextVersion;
  }

  async palautaHyvaksymisEsityksenTilaMuokkaukseksiJaAsetaSyy(input: { oid: string; versio: number; syy: string }): Promise<number> {
    const { oid, versio, syy } = input;
    const nextVersion = versio + 1;
    const params = new UpdateCommand({
      TableName: config.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression:
        "SET " +
        "#versio = :versio, " +
        "#muokattavaHyvaksymisEsitys.#tila = :muokkaus, " +
        "#muokattavaHyvaksymisEsitys.#palautusSyy = :syy, " +
        "#muokattavaHyvaksymisEsitys.#lahetyskohde = :lahetyskohde, " +
        "#paivitetty = :paivitetty",
      ExpressionAttributeNames: {
        "#versio": "versio",
        "#muokattavaHyvaksymisEsitys": "muokattavaHyvaksymisEsitys",
        "#tila": "tila",
        "#paivitetty": "paivitetty",
        "#palautusSyy": "palautusSyy",
        "#lahetyskohde": "lahetyskohde",
      },
      ExpressionAttributeValues: {
        ":versio": nextVersion,
        ":muokkaus": API.HyvaksymisTila.MUOKKAUS,
        ":paivitetty": nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
        ":syy": syy,
        ":lahetyskohde": null,
        ":versioFromInput": versio,
      },
      ConditionExpression: "(attribute_not_exists(#versio) OR #versio = :versioFromInput)",
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
    return nextVersion;
  }

  async tallennaMuokattavaHyvaksymisEsitys(input: {
    oid: string;
    versio: number;
    muokattavaHyvaksymisEsitys: MuokattavaHyvaksymisEsitys;
    muokkaaja: string;
    poistaPalautuspiste?: boolean;
  }): Promise<number> {
    const { oid, versio, muokattavaHyvaksymisEsitys, muokkaaja, poistaPalautuspiste } = input;
    const nextVersion = versio + 1;
    const params = new UpdateCommand({
      TableName: config.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression:
        "SET " +
        "#versio = :versio, " +
        "#muokattavaHyvaksymisEsitys = :muokattavaHyvaksymisEsitys, " +
        "#paivitetty = :paivitetty" +
        (poistaPalautuspiste ? " REMOVE #palautuspiste" : ""),
      ExpressionAttributeNames: {
        "#versio": "versio",
        "#muokattavaHyvaksymisEsitys": "muokattavaHyvaksymisEsitys",
        "#paivitetty": "paivitetty",
        ...(poistaPalautuspiste ? { "#palautuspiste": "hyvaksymisEsityksenTiedostojenPalautuspiste" } : {}),
      },
      ExpressionAttributeValues: {
        ":versio": nextVersion,
        ":muokattavaHyvaksymisEsitys": { ...muokattavaHyvaksymisEsitys, muokkaaja },
        ":paivitetty": nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
        ":versioFromInput": versio,
      },
      ConditionExpression: "(attribute_not_exists(#versio) OR #versio = :versioFromInput)",
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
    return nextVersion;
  }

  async tallennaEnnakkoNeuvottelu(input: {
    oid: string;
    versio: number;
    ennakkoNeuvottelu: DBEnnakkoNeuvottelu;
    ennakkoNeuvotteluJulkaisu: DBEnnakkoNeuvotteluJulkaisu | undefined;
    muokkaaja: string;
  }): Promise<number> {
    const { oid, versio, ennakkoNeuvottelu, ennakkoNeuvotteluJulkaisu, muokkaaja } = input;
    const nextVersion = versio + 1;
    const names: Record<string, string> = {
      "#versio": "versio",
      "#ennakkoNeuvottelu": "ennakkoNeuvottelu",
      "#paivitetty": "paivitetty",
    };
    const values: Record<string, any> = {
      ":versio": nextVersion,
      ":ennakkoNeuvottelu": { ...ennakkoNeuvottelu, muokkaaja },
      ":paivitetty": nyt().format(FULL_DATE_TIME_FORMAT_WITH_TZ),
      ":versioFromInput": versio,
    };
    if (ennakkoNeuvotteluJulkaisu) {
      names["#ennakkoNeuvotteluJulkaisu"] = "ennakkoNeuvotteluJulkaisu";
      values[":ennakkoNeuvotteluJulkaisu"] = { ...ennakkoNeuvotteluJulkaisu, muokkaaja };
    }
    const params = new UpdateCommand({
      TableName: config.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression:
        "SET #versio = :versio, #ennakkoNeuvottelu = :ennakkoNeuvottelu, #paivitetty = :paivitetty" +
        (ennakkoNeuvotteluJulkaisu ? ", #ennakkoNeuvotteluJulkaisu = :ennakkoNeuvotteluJulkaisu" : ""),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ConditionExpression: "(attribute_not_exists(#versio) OR #versio = :versioFromInput)",
    });

    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
    return nextVersion;
  }

  async paivitaEnnakkoNeuvottelunVastaanottajat(oid: string, vastaanottajat: SahkopostiVastaanottaja[]) {
    const params = new UpdateCommand({
      TableName: config.projektiTableName,
      Key: {
        oid,
      },
      UpdateExpression: "SET #ennakkoNeuvotteluJulkaisu.#vastaanottajat = :vastaanottajat",
      ExpressionAttributeNames: {
        "#ennakkoNeuvotteluJulkaisu": "ennakkoNeuvotteluJulkaisu",
        "#vastaanottajat": "vastaanottajat",
      },
      ExpressionAttributeValues: { ":vastaanottajat": vastaanottajat },
    });
    await HyvaksymisEsityksenDynamoKutsut.sendUpdateCommandToDynamoDB(params);
  }

  async haeEnnakkoNeuvottelunTiedostoTiedot(oid: string): Promise<ProjektiTiedostoineen> {
    const params = new GetCommand({
      TableName: this.projektiTableName,
      Key: { oid },
      ConsistentRead: true,
      ProjectionExpression:
        "oid, " +
        "versio, " +
        "salt, " +
        "kielitiedot, " +
        "kayttoOikeudet, " +
        "asianhallinta, " +
        "euRahoitus, " +
        "velho, " +
        "aloitusKuulutusJulkaisut, " +
        "vuorovaikutusKierrosJulkaisut, " +
        "ennakkoNeuvottelu, " +
        "ennakkoNeuvotteluJulkaisu, " +
        "aineistoHandledAt, " +
        "ennakkoNeuvotteluAineistoPaketti, " +
        "hyvaksymisPaatosVaihe, " +
        "jatkoPaatos1Vaihe, " +
        "jatkoPaatos2Vaihe",
    });

    try {
      const dynamoDBDocumentClient = getDynamoDBDocumentClient();
      const data = await dynamoDBDocumentClient.send(params);
      if (!data.Item) {
        log.error(`Projektia oid:lla ${oid} ei löydy`);
        throw new NotFoundError(`Projektia oid:lla ${oid} ei löydy`);
      }
      const projekti = data.Item as ProjektiTiedostoineen;
      projekti.nahtavillaoloVaiheJulkaisut = await nahtavillaoloVaiheJulkaisuDatabase.getAllForProjekti(oid, true);
      const entities = await projektiEntityDatabase.getAllForProjekti(oid, true);
      const entitiesByType = groupProjektiEntitiesByType(entities);
      projekti.hyvaksymisPaatosVaiheJulkaisut = entitiesByType.hyvaksymisPaatosVaiheJulkaisut;
      projekti.jatkoPaatos1VaiheJulkaisut = entitiesByType.jatkoPaatos1VaiheJulkaisut;
      projekti.jatkoPaatos2VaiheJulkaisut = entitiesByType.jatkoPaatos2VaiheJulkaisut;
      return projekti;
    } catch (e) {
      log.error(e instanceof Error ? e.message : String(e), { params });
      throw e;
    }
  }
}

const projektiDatabase = new HyvaksymisEsityksenDynamoKutsut(config.projektiTableName ?? "missing");
export default projektiDatabase;
