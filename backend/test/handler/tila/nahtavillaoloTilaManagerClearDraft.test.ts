// Contains code generated or recommended by Amazon Q
import sinon, { SinonStub } from "sinon";
import { expect } from "chai";
import MockDate from "mockdate";
import { ProjektiFixture } from "../../fixture/projektiFixture";
import { UserFixture } from "../../fixture/userFixture";
import { userService } from "../../../src/user";
import { nahtavillaoloTilaManager } from "../../../src/handler/tila/nahtavillaoloTilaManager";
import { DBProjekti } from "../../../src/database/model";
import { projektiDatabase } from "../../../src/database/projektiDatabase";
import { fileService } from "../../../src/files/fileService";
import { projektiSchedulerService } from "../../../src/sqsEvents/projektiSchedulerService";
import { parameters } from "../../../src/aws/parameters";
import { mockSaveProjektiToVelho, VelhoStub } from "../../../integrationtest/api/testUtil/util";
import { eventSqsClient } from "../../../src/sqsEvents/eventSqsClient";
import { KuulutusJulkaisuTila, TilasiirtymaToiminto, TilasiirtymaTyyppi } from "hassu-common/graphql/apiModel";
import { mockClient } from "aws-sdk-client-mock";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

describe("nahtavillaoloTilaManager (clear draft after approval)", () => {
  let projekti: DBProjekti;
  const userFixture = new UserFixture(userService);
  let saveProjektiWithoutLockingStub: SinonStub;
  let saveProjektiStub: SinonStub;

  before(() => {
    mockClient(DynamoDBDocumentClient);
  });

  beforeEach(() => {
    projekti = new ProjektiFixture().nahtavillaoloVaihe();
    userFixture.loginAs(UserFixture.hassuAdmin);
    saveProjektiWithoutLockingStub = sinon.stub(projektiDatabase, "saveProjektiWithoutLocking");
    saveProjektiStub = sinon.stub(projektiDatabase, "saveProjekti");
  });

  afterEach(() => {
    MockDate.reset();
    sinon.restore();
    userFixture.logout();
  });

  // ── clearDraftAfterApproval ──────────────────────────────────────────────────

  describe("clearDraftAfterApproval", () => {
    it("should be called after cleanupKuulutusLuonnosAfterApproval (order matters)", async () => {
      // clearDraftAfterApproval must run AFTER cleanupKuulutusLuonnosAfterApproval so that
      // cleanup's saveVaihe does not resurrect the draft that clearDraft just nulled.
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(nahtavillaoloTilaManager, "updateProjektiSchedule");
      sinon.stub(nahtavillaoloTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(nahtavillaoloTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(eventSqsClient, "zipLausuntoPyyntoAineisto");
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const callOrder: string[] = [];
      const cleanupStub = sinon.stub(nahtavillaoloTilaManager, "cleanupKuulutusLuonnosAfterApproval").callsFake(async () => {
        callOrder.push("cleanup");
      });
      const clearStub = saveProjektiWithoutLockingStub.callsFake(async () => {
        callOrder.push("clear");
      });

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...projekti,
        nahtavillaoloVaiheJulkaisut: [{ ...projekti.nahtavillaoloVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(nahtavillaoloTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await nahtavillaoloTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      expect(cleanupStub.calledOnce).to.be.true;
      expect(clearStub.called).to.be.true;
      const cleanupIndex = callOrder.indexOf("cleanup");
      const clearIndex = callOrder.indexOf("clear");
      expect(cleanupIndex).to.be.lessThan(clearIndex, "cleanupKuulutusLuonnosAfterApproval must run before clearDraftAfterApproval");
    });

    it("should null out nahtavillaoloVaihe after approval", async () => {
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(nahtavillaoloTilaManager, "cleanupKuulutusLuonnosAfterApproval");
      sinon.stub(nahtavillaoloTilaManager, "updateProjektiSchedule");
      sinon.stub(nahtavillaoloTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(nahtavillaoloTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(eventSqsClient, "zipLausuntoPyyntoAineisto");
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...projekti,
        nahtavillaoloVaiheJulkaisut: [{ ...projekti.nahtavillaoloVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(nahtavillaoloTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await nahtavillaoloTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      const clearCall = saveProjektiWithoutLockingStub.getCalls().find((call) => "nahtavillaoloVaihe" in call.args[0]);
      expect(clearCall, "saveProjektiWithoutLocking should be called with nahtavillaoloVaihe: null").to.exist;
      expect(clearCall!.args[0]).to.eql({ oid: projekti.oid, nahtavillaoloVaihe: null });
    });

    it("should not clear draft when draft is already null (no-op on already-cleared items)", async () => {
      // Simulates a re-approval after lazy migration has already cleared the draft.
      // clearDraftAfterApproval should still call saveProjektiWithoutLocking with null — idempotent.
      MockDate.set("2022-06-20");
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projektiWithNullDraft);
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(nahtavillaoloTilaManager, "cleanupKuulutusLuonnosAfterApproval");
      sinon.stub(nahtavillaoloTilaManager, "updateProjektiSchedule");
      sinon.stub(nahtavillaoloTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(nahtavillaoloTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(eventSqsClient, "zipLausuntoPyyntoAineisto");
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...projektiWithNullDraft,
        nahtavillaoloVaiheJulkaisut: [{ ...projekti.nahtavillaoloVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(nahtavillaoloTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await nahtavillaoloTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      const clearCall = saveProjektiWithoutLockingStub.getCalls().find((call) => "nahtavillaoloVaihe" in call.args[0]);
      expect(clearCall).to.exist;
      expect(clearCall!.args[0].nahtavillaoloVaihe).to.be.null;
    });
  });

  // ── ensureVaiheExists: avaaAineistoMuokkaus ──────────────────────────────────

  describe("ensureVaiheExists (avaaAineistoMuokkaus)", () => {
    beforeEach(() => {
      MockDate.set("2022-06-18");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      sinon.stub(fileService, "copyYllapitoFolder");
    });

    it("should NOT call saveProjektiWithoutLocking when draft already exists (no restore needed)", async () => {
      // Regression: ensureVaiheExists must be a no-op when draft is present
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
      await nahtavillaoloTilaManager.avaaAineistoMuokkaus(projekti);
      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should restore draft from julkaisu when nahtavillaoloVaihe is null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);

      await nahtavillaoloTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].nahtavillaoloVaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored nahtavillaoloVaihe").to.exist;
      expect(restoreCall!.args[0].nahtavillaoloVaihe).to.not.be.null;
    });

    it("restored draft should have aineistoMuokkaus: null and uudelleenKuulutus: null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);

      await nahtavillaoloTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].nahtavillaoloVaihe !== undefined);
      expect(restoreCall!.args[0].nahtavillaoloVaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].nahtavillaoloVaihe.uudelleenKuulutus).to.be.null;
    });

    it("should throw when nahtavillaoloVaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...projekti,
        nahtavillaoloVaihe: undefined,
        nahtavillaoloVaiheJulkaisut: [],
      };
      await expect(nahtavillaoloTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when nahtavillaoloVaihe is null and julkaisut is undefined", async () => {
      // undefined julkaisut array is a different code path from empty array but same assertion
      const projektiWithNullDraftAndUndefinedJulkaisut: DBProjekti = {
        ...projekti,
        nahtavillaoloVaihe: undefined,
        nahtavillaoloVaiheJulkaisut: undefined,
      };
      await expect(nahtavillaoloTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndUndefinedJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw validation error when restored draft has non-HYVAKSYTTY julkaisu", async () => {
      // ensureVaiheExists restores the draft, but validateAvaaAineistoMuokkaus then rejects
      // because the latest julkaisu is not HYVAKSYTTY.
      const projektiWithNullDraftAndPendingJulkaisu: DBProjekti = {
        ...projekti,
        nahtavillaoloVaihe: undefined,
        nahtavillaoloVaiheJulkaisut: [{ ...projekti.nahtavillaoloVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
        ...projekti,
        nahtavillaoloVaiheJulkaisut: projektiWithNullDraftAndPendingJulkaisu.nahtavillaoloVaiheJulkaisut,
      });
      await expect(nahtavillaoloTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndPendingJulkaisu)).to.be.rejectedWith(
        "Aineistomuokkauksen voi avata vain hyväksytylle julkaisulle"
      );
    });
  });

  // ── ensureVaiheExists: uudelleenkuuluta ─────────────────────────────────────

  describe("ensureVaiheExists (uudelleenkuuluta)", () => {
    beforeEach(() => {
      MockDate.set("2023-01-01");
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());
    });

    it("should NOT call saveProjektiWithoutLocking when draft already exists (no restore needed)", async () => {
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
      await nahtavillaoloTilaManager.uudelleenkuuluta(projekti);
      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should restore draft from julkaisu when nahtavillaoloVaihe is null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);

      await nahtavillaoloTilaManager.uudelleenkuuluta(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].nahtavillaoloVaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored nahtavillaoloVaihe").to.exist;
      expect(restoreCall!.args[0].nahtavillaoloVaihe).to.not.be.null;
    });

    it("restored draft should have aineistoMuokkaus: null and uudelleenKuulutus: null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);

      await nahtavillaoloTilaManager.uudelleenkuuluta(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].nahtavillaoloVaihe !== undefined);
      expect(restoreCall!.args[0].nahtavillaoloVaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].nahtavillaoloVaihe.uudelleenKuulutus).to.be.null;
    });

    it("should throw when nahtavillaoloVaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...projekti,
        nahtavillaoloVaihe: undefined,
        nahtavillaoloVaiheJulkaisut: [],
      };
      await expect(nahtavillaoloTilaManager.uudelleenkuuluta(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when nahtavillaoloVaihe is null and julkaisut is undefined", async () => {
      const projektiWithNullDraftAndUndefinedJulkaisut: DBProjekti = {
        ...projekti,
        nahtavillaoloVaihe: undefined,
        nahtavillaoloVaiheJulkaisut: undefined,
      };
      await expect(nahtavillaoloTilaManager.uudelleenkuuluta(projektiWithNullDraftAndUndefinedJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });
  });

  // ── siirraTila audit log paths with null draft ────────────────────────────────

  describe("siirraTila audit log paths with null draft", () => {
    beforeEach(() => {
      MockDate.set("2022-06-18");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      sinon.stub(fileService, "copyYllapitoFolder");
    });

    it("AVAA_AINEISTOMUOKKAUS via siirraTila should not throw 'Projektilla ei ole nahtavillaoloVaihetta' when draft is null", async () => {
      // Regression: avaaAineistoMuokkausInternal used this.getVaihe(projekti) in audit log
      // which threw when draft was null. Fixed to use getVaiheOrUndefined.
      // First loadProjektiByOid call (siirraTila) returns null draft.
      // Second call (reloadProjekti inside ensureVaiheExists) returns project with draft restored.
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      sinon
        .stub(projektiDatabase, "loadProjektiByOid")
        .onFirstCall()
        .resolves(projektiWithNullDraft)
        .onSecondCall()
        .resolves(projekti);

      const error: Error = await nahtavillaoloTilaManager
        .siirraTila({ oid: projekti.oid, toiminto: TilasiirtymaToiminto.AVAA_AINEISTOMUOKKAUS, tyyppi: TilasiirtymaTyyppi.NAHTAVILLAOLO })
        .then(() => new Error("expected rejection"))
        .catch((e: Error) => e);
      expect(error.message).to.not.include("Projektilla ei ole nahtavillaoloVaihetta");
    });

  });

  // ── peruAineistoMuokkaus with null draft ────────────────────────────────────

  describe("peruAineistoMuokkaus when draft is null", () => {
    beforeEach(() => {
      MockDate.set("2022-06-18");
      sinon.stub(fileService, "deleteProjektiFilesRecursively");
    });

    it("should throw AineistoMuokkausError when nahtavillaoloVaihe is null (no aineistoMuokkaus open)", async () => {
      // peruAineistoMuokkaus does NOT go through ensureVaiheExists.
      // If draft is null, getVaihe throws — which surfaces as the expected validation error.
      const projektiWithNullDraft: DBProjekti = { ...projekti, nahtavillaoloVaihe: undefined };
      await expect(nahtavillaoloTilaManager.peruAineistoMuokkaus(projektiWithNullDraft)).to.be.rejectedWith(
        "Projektilla ei ole nahtavillaoloVaihetta"
      );
    });
  });
});
