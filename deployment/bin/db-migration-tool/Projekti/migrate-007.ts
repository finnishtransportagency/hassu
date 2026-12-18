// Contains code generated or recommended by Amazon Q
import { QueryCommand, ScanCommand, UpdateCommandInput } from "@aws-sdk/lib-dynamodb";
import { ddb } from "../ddb";
import { PagedMigrationRunPlan } from "../types";
import { DBProjekti } from "../../../../backend/src/database/model";
import { KuulutusJulkaisuTila } from "hassu-common/graphql/apiModel";

type DraftField = "nahtavillaoloVaihe" | "hyvaksymisPaatosVaihe" | "jatkoPaatos1Vaihe" | "jatkoPaatos2Vaihe";

/**
 * Removes draft fields (nahtavillaoloVaihe, hyvaksymisPaatosVaihe, jatkoPaatos1Vaihe, jatkoPaatos2Vaihe)
 * from Projekti items where the corresponding vaihe has at least one HYVAKSYTTY julkaisu.
 *
 * This is the retroactive (lazy) migration counterpart to the clearDraftAfterApproval() logic
 * introduced in KuulutusTilaManager. Items that were approved before that code was deployed
 * still carry the draft in the main Projekti item, bloating it towards the 400 kb DynamoDB limit.
 *
 * Condition: draft field exists AND at least one julkaisu for that vaihe has tila = HYVAKSYTTY.
 * Safe to re-run: REMOVE on a non-existent attribute is a no-op in DynamoDB.
 */
const migrate007: PagedMigrationRunPlan = async (options) => {
  const { environment } = options.migrateOptions;

  // Scan only items that still have at least one of the draft fields present.
  const page = await ddb.send(
    new ScanCommand({
      TableName: options.tableName,
      ExclusiveStartKey: options.startKey,
      Limit: 25,
      ProjectionExpression: "#oid, #nahtvaihe, #hyvvaihe, #j1vaihe, #j2vaihe",
      FilterExpression:
        "attribute_exists(#nahtvaihe) OR attribute_exists(#hyvvaihe) OR attribute_exists(#j1vaihe) OR attribute_exists(#j2vaihe)",
      ExpressionAttributeNames: {
        "#oid": "oid",
        "#nahtvaihe": "nahtavillaoloVaihe",
        "#hyvvaihe": "hyvaksymisPaatosVaihe",
        "#j1vaihe": "jatkoPaatos1Vaihe",
        "#j2vaihe": "jatkoPaatos2Vaihe",
      },
    })
  );

  const projektis = (page.Items ?? []) as Pick<
    DBProjekti,
    "oid" | "nahtavillaoloVaihe" | "hyvaksymisPaatosVaihe" | "jatkoPaatos1Vaihe" | "jatkoPaatos2Vaihe"
  >[];

  const updateInput: UpdateCommandInput[] = [];

  for (const projekti of projektis) {
    const fieldsToRemove = await resolveFieldsToRemove(projekti, environment);
    if (fieldsToRemove.length === 0) {
      continue;
    }

    // Build REMOVE expression: "REMOVE #f0, #f1, ..."
    const expressionAttributeNames: Record<string, string> = {};
    fieldsToRemove.forEach((field, i) => {
      expressionAttributeNames[`#f${i}`] = field;
    });
    const removeExpression = "REMOVE " + fieldsToRemove.map((_, i) => `#f${i}`).join(", ");

    updateInput.push({
      TableName: options.tableName,
      Key: { oid: projekti.oid },
      UpdateExpression: removeExpression,
      ExpressionAttributeNames: expressionAttributeNames,
    });
  }

  return { updateInput, lastEvaluatedKey: page.LastEvaluatedKey };
};

/**
 * Returns the draft field names that should be removed for this projekti.
 * A field is removed only if the draft exists AND the corresponding vaihe
 * has at least one HYVAKSYTTY julkaisu.
 */
async function resolveFieldsToRemove(
  projekti: Pick<DBProjekti, "oid" | "nahtavillaoloVaihe" | "hyvaksymisPaatosVaihe" | "jatkoPaatos1Vaihe" | "jatkoPaatos2Vaihe">,
  environment: string
): Promise<DraftField[]> {
  const fieldsToRemove: DraftField[] = [];

  // nahtavillaoloVaihe: julkaisut are in a separate NahtavillaoloVaiheJulkaisu-<env> table
  if (projekti.nahtavillaoloVaihe) {
    const hasHyvaksytty = await hasHyvaksyttyNahtavillaoloJulkaisu(projekti.oid, environment);
    if (hasHyvaksytty) {
      fieldsToRemove.push("nahtavillaoloVaihe");
    }
  }

  // hyvaksymisPaatosVaihe, jatkoPaatos1Vaihe, jatkoPaatos2Vaihe: julkaisut are in ProjektiData-<env>
  const paatosChecks: { field: DraftField; sortKeyPrefix: string }[] = [
    { field: "hyvaksymisPaatosVaihe", sortKeyPrefix: "JULKAISU#HYVAKSYMISPAATOS#" },
    { field: "jatkoPaatos1Vaihe", sortKeyPrefix: "JULKAISU#JATKOPAATOS1#" },
    { field: "jatkoPaatos2Vaihe", sortKeyPrefix: "JULKAISU#JATKOPAATOS2#" },
  ];

  for (const { field, sortKeyPrefix } of paatosChecks) {
    if (projekti[field]) {
      const hasHyvaksytty = await hasHyvaksyttyProjektiDataJulkaisu(projekti.oid, sortKeyPrefix, environment);
      if (hasHyvaksytty) {
        fieldsToRemove.push(field);
      }
    }
  }

  return fieldsToRemove;
}

async function hasHyvaksyttyNahtavillaoloJulkaisu(projektiOid: string, environment: string): Promise<boolean> {
  const result = await ddb.send(
    new QueryCommand({
      TableName: `NahtavillaoloVaiheJulkaisu-${environment}`,
      KeyConditionExpression: "#projektiOid = :oid",
      FilterExpression: "#tila = :hyvaksytty",
      ExpressionAttributeNames: {
        "#projektiOid": "projektiOid",
        "#tila": "tila",
      },
      ExpressionAttributeValues: {
        ":oid": projektiOid,
        ":hyvaksytty": KuulutusJulkaisuTila.HYVAKSYTTY,
      },
      Select: "COUNT",
    })
  );
  return (result.Count ?? 0) > 0;
}

async function hasHyvaksyttyProjektiDataJulkaisu(projektiOid: string, sortKeyPrefix: string, environment: string): Promise<boolean> {
  const result = await ddb.send(
    new QueryCommand({
      TableName: `ProjektiData-${environment}`,
      KeyConditionExpression: "#projektiOid = :oid AND begins_with(#sortKey, :prefix)",
      FilterExpression: "#tila = :hyvaksytty",
      ExpressionAttributeNames: {
        "#projektiOid": "projektiOid",
        "#sortKey": "sortKey",
        "#tila": "tila",
      },
      ExpressionAttributeValues: {
        ":oid": projektiOid,
        ":prefix": sortKeyPrefix,
        ":hyvaksytty": KuulutusJulkaisuTila.HYVAKSYTTY,
      },
      Select: "COUNT",
    })
  );
  return (result.Count ?? 0) > 0;
}

export default migrate007;
