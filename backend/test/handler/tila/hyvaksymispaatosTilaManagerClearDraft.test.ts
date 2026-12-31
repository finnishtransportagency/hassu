// Contains code generated or recommended by Amazon Q
import sinon, { SinonStub } from "sinon";
import { expect } from "chai";
import MockDate from "mockdate";
import { ProjektiFixture } from "../../fixture/projektiFixture";
import { UserFixture } from "../../fixture/userFixture";
import { userService } from "../../../src/user";
import { hyvaksymisPaatosVaiheTilaManager } from "../../../src/handler/tila/hyvaksymisPaatosVaiheTilaManager";
import { jatkoPaatos1VaiheTilaManager } from "../../../src/handler/tila/jatkoPaatos1VaiheTilaManager";
import { jatkoPaatos2VaiheTilaManager } from "../../../src/handler/tila/jatkoPaatos2VaiheTilaManager";
import { DBProjekti } from "../../../src/database/model";
import { projektiDatabase } from "../../../src/database/projektiDatabase";
import { fileService } from "../../../src/files/fileService";
import { projektiSchedulerService } from "../../../src/sqsEvents/projektiSchedulerService";
import { parameters } from "../../../src/aws/parameters";
import { mockSaveProjektiToVelho, VelhoStub } from "../../../integrationtest/api/testUtil/util";
import { KuulutusJulkaisuTila } from "hassu-common/graphql/apiModel";
import { mockClient } from "aws-sdk-client-mock";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

describe("hyvaksymisPaatosTilaManager (clear draft after approval)", () => {
  let projekti: DBProjekti;
  const userFixture = new UserFixture(userService);
  let saveProjektiWithoutLockingStub: SinonStub;
  let saveProjektiStub: SinonStub;

  before(() => {
    mockClient(DynamoDBDocumentClient);
  });

  beforeEach(() => {
    projekti = new ProjektiFixture().dbProjektiKaikkiVaiheetSaame();
    delete projekti.jatkoPaatos1Vaihe;
    delete projekti.jatkoPaatos1VaiheJulkaisut;
    delete projekti.jatkoPaatos2Vaihe;
    delete projekti.jatkoPaatos2VaiheJulkaisut;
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
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "updateProjektiSchedule");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const callOrder: string[] = [];
      const cleanupStub = sinon.stub(hyvaksymisPaatosVaiheTilaManager, "cleanupKuulutusLuonnosAfterApproval").callsFake(async () => {
        callOrder.push("cleanup");
      });
      const clearStub = saveProjektiWithoutLockingStub.callsFake(async () => {
        callOrder.push("clear");
      });

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaiheJulkaisut: [{ ...projekti.hyvaksymisPaatosVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await hyvaksymisPaatosVaiheTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      expect(cleanupStub.calledOnce).to.be.true;
      expect(clearStub.called).to.be.true;
      const cleanupIndex = callOrder.indexOf("cleanup");
      const clearIndex = callOrder.indexOf("clear");
      expect(cleanupIndex).to.be.lessThan(clearIndex, "cleanupKuulutusLuonnosAfterApproval must run before clearDraftAfterApproval");
    });

    it("should null out hyvaksymisPaatosVaihe after approval", async () => {
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "cleanupKuulutusLuonnosAfterApproval");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "updateProjektiSchedule");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaiheJulkaisut: [{ ...projekti.hyvaksymisPaatosVaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(hyvaksymisPaatosVaiheTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await hyvaksymisPaatosVaiheTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      const clearCall = saveProjektiWithoutLockingStub.getCalls().find((call) => "hyvaksymisPaatosVaihe" in call.args[0]);
      expect(clearCall, "saveProjektiWithoutLocking should be called with hyvaksymisPaatosVaihe: null").to.exist;
      expect(clearCall!.args[0]).to.eql({ oid: projekti.oid, hyvaksymisPaatosVaihe: null });
    });
  });

  // ── ensureVaiheExists: avaaAineistoMuokkaus ──────────────────────────────────

  describe("ensureVaiheExists (avaaAineistoMuokkaus)", () => {
    beforeEach(() => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "copyYllapitoFolder");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
    });

    it("should NOT call saveProjektiWithoutLocking when draft already exists (no restore needed)", async () => {
      await hyvaksymisPaatosVaiheTilaManager.avaaAineistoMuokkaus(projekti);
      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should restore draft from julkaisu when hyvaksymisPaatosVaihe is null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, hyvaksymisPaatosVaihe: undefined };

      await hyvaksymisPaatosVaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].hyvaksymisPaatosVaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored hyvaksymisPaatosVaihe").to.exist;
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe).to.not.be.null;
    });

    it("restored draft should have aineistoMuokkaus: null and uudelleenKuulutus: null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, hyvaksymisPaatosVaihe: undefined };

      await hyvaksymisPaatosVaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].hyvaksymisPaatosVaihe !== undefined);
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe.uudelleenKuulutus).to.be.null;
    });

    it("should throw when hyvaksymisPaatosVaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaihe: undefined,
        hyvaksymisPaatosVaiheJulkaisut: [],
      };
      await expect(hyvaksymisPaatosVaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when hyvaksymisPaatosVaihe is null and julkaisut is undefined", async () => {
      const projektiWithNullDraftAndUndefinedJulkaisut: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaihe: undefined,
        hyvaksymisPaatosVaiheJulkaisut: undefined,
      };
      await expect(hyvaksymisPaatosVaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndUndefinedJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });
  });

  // ── ensureVaiheExists: uudelleenkuuluta ─────────────────────────────────────

  describe("ensureVaiheExists (uudelleenkuuluta)", () => {
    beforeEach(() => {
      MockDate.set("2023-01-01");
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti);
      mockSaveProjektiToVelho(new VelhoStub());
    });

    it("should NOT call saveProjektiWithoutLocking when draft already exists (no restore needed)", async () => {
      await hyvaksymisPaatosVaiheTilaManager.uudelleenkuuluta(projekti);
      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should restore draft from julkaisu when hyvaksymisPaatosVaihe is null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, hyvaksymisPaatosVaihe: undefined };

      await hyvaksymisPaatosVaiheTilaManager.uudelleenkuuluta(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].hyvaksymisPaatosVaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored hyvaksymisPaatosVaihe").to.exist;
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe).to.not.be.null;
    });

    it("restored draft should have aineistoMuokkaus: null and uudelleenKuulutus: null", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, hyvaksymisPaatosVaihe: undefined };

      await hyvaksymisPaatosVaiheTilaManager.uudelleenkuuluta(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].hyvaksymisPaatosVaihe !== undefined);
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].hyvaksymisPaatosVaihe.uudelleenKuulutus).to.be.null;
    });

    it("should throw when hyvaksymisPaatosVaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaihe: undefined,
        hyvaksymisPaatosVaiheJulkaisut: [],
      };
      await expect(hyvaksymisPaatosVaiheTilaManager.uudelleenkuuluta(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when hyvaksymisPaatosVaihe is null and julkaisut is undefined", async () => {
      const projektiWithNullDraftAndUndefinedJulkaisut: DBProjekti = {
        ...projekti,
        hyvaksymisPaatosVaihe: undefined,
        hyvaksymisPaatosVaiheJulkaisut: undefined,
      };
      await expect(hyvaksymisPaatosVaiheTilaManager.uudelleenkuuluta(projektiWithNullDraftAndUndefinedJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });
  });

  // ── peruAineistoMuokkaus with null draft ────────────────────────────────────

  describe("peruAineistoMuokkaus when draft is null", () => {
    beforeEach(() => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "deleteProjektiFilesRecursively");
    });

    it("should throw when hyvaksymisPaatosVaihe is null (no aineistoMuokkaus open)", async () => {
      const projektiWithNullDraft: DBProjekti = { ...projekti, hyvaksymisPaatosVaihe: undefined };
      await expect(hyvaksymisPaatosVaiheTilaManager.peruAineistoMuokkaus(projektiWithNullDraft)).to.be.rejectedWith(
        "Projektilla ei ole hyvaksymisPaatosVaihetta"
      );
    });
  });

  // ── jatkoPaatos1VaiheTilaManager ────────────────────────────────────────────

  describe("jatkoPaatos1VaiheTilaManager", () => {
    let jatkoProjekti: DBProjekti;

    beforeEach(() => {
      jatkoProjekti = new ProjektiFixture().dbProjektiKaikkiVaiheetSaame();
      delete jatkoProjekti.hyvaksymisPaatosVaihe;
      delete jatkoProjekti.hyvaksymisPaatosVaiheJulkaisut;
      delete jatkoProjekti.jatkoPaatos2Vaihe;
      delete jatkoProjekti.jatkoPaatos2VaiheJulkaisut;
    });

    it("should null out jatkoPaatos1Vaihe after approval", async () => {
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(jatkoPaatos1VaiheTilaManager, "cleanupKuulutusLuonnosAfterApproval");
      sinon.stub(jatkoPaatos1VaiheTilaManager, "updateProjektiSchedule");
      sinon.stub(jatkoPaatos1VaiheTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(jatkoPaatos1VaiheTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...jatkoProjekti,
        jatkoPaatos1VaiheJulkaisut: [{ ...jatkoProjekti.jatkoPaatos1VaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(jatkoPaatos1VaiheTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await jatkoPaatos1VaiheTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      const clearCall = saveProjektiWithoutLockingStub.getCalls().find((call) => "jatkoPaatos1Vaihe" in call.args[0]);
      expect(clearCall, "saveProjektiWithoutLocking should be called with jatkoPaatos1Vaihe: null").to.exist;
      expect(clearCall!.args[0]).to.eql({ oid: jatkoProjekti.oid, jatkoPaatos1Vaihe: null });
    });

    it("should restore jatkoPaatos1Vaihe draft from julkaisu when null (avaaAineistoMuokkaus)", async () => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "copyYllapitoFolder");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      const projektiWithNullDraft: DBProjekti = { ...jatkoProjekti, jatkoPaatos1Vaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(jatkoProjekti);

      await jatkoPaatos1VaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].jatkoPaatos1Vaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored jatkoPaatos1Vaihe").to.exist;
      expect(restoreCall!.args[0].jatkoPaatos1Vaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].jatkoPaatos1Vaihe.uudelleenKuulutus).to.be.null;
    });

    it("should NOT restore jatkoPaatos1Vaihe when draft already exists (avaaAineistoMuokkaus)", async () => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "copyYllapitoFolder");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(jatkoProjekti);

      await jatkoPaatos1VaiheTilaManager.avaaAineistoMuokkaus(jatkoProjekti);

      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should throw when jatkoPaatos1Vaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...jatkoProjekti,
        jatkoPaatos1Vaihe: undefined,
        jatkoPaatos1VaiheJulkaisut: [],
      };
      await expect(jatkoPaatos1VaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when jatkoPaatos1Vaihe is null (peruAineistoMuokkaus)", async () => {
      sinon.stub(fileService, "deleteProjektiFilesRecursively");
      const projektiWithNullDraft: DBProjekti = { ...jatkoProjekti, jatkoPaatos1Vaihe: undefined };
      await expect(jatkoPaatos1VaiheTilaManager.peruAineistoMuokkaus(projektiWithNullDraft)).to.be.rejectedWith(
        "Projektilla ei ole jatkoPaatos1Vaihetta"
      );
    });
  });

  // ── jatkoPaatos2VaiheTilaManager ────────────────────────────────────────────

  describe("jatkoPaatos2VaiheTilaManager clearDraftAfterApproval", () => {
    let jatkoProjekti: DBProjekti;

    beforeEach(() => {
      jatkoProjekti = new ProjektiFixture().dbProjektiKaikkiVaiheetSaame();
      delete jatkoProjekti.hyvaksymisPaatosVaihe;
      delete jatkoProjekti.hyvaksymisPaatosVaiheJulkaisut;
      delete jatkoProjekti.jatkoPaatos1Vaihe;
      delete jatkoProjekti.jatkoPaatos1VaiheJulkaisut;
    });

    it("should null out jatkoPaatos2Vaihe after approval", async () => {
      MockDate.set("2022-06-20");
      sinon.stub(projektiDatabase, "updateJulkaisuToList");
      sinon.stub(jatkoPaatos2VaiheTilaManager, "cleanupKuulutusLuonnosAfterApproval");
      sinon.stub(jatkoPaatos2VaiheTilaManager, "updateProjektiSchedule");
      sinon.stub(jatkoPaatos2VaiheTilaManager, "sendApprovalMailsAndAttachments");
      sinon.stub(jatkoPaatos2VaiheTilaManager, "handleAsianhallintaSynkronointi" as any);
      sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").resolves(false);
      sinon.stub(parameters, "isUspaIntegrationEnabled").resolves(false);
      mockSaveProjektiToVelho(new VelhoStub());

      const projektiOdottaaHyvaksyntaa: DBProjekti = {
        ...jatkoProjekti,
        jatkoPaatos2VaiheJulkaisut: [{ ...jatkoProjekti.jatkoPaatos2VaiheJulkaisut![0], tila: KuulutusJulkaisuTila.ODOTTAA_HYVAKSYNTAA }],
      };
      sinon.stub(jatkoPaatos2VaiheTilaManager, "reloadProjekti").resolves(projektiOdottaaHyvaksyntaa);

      await jatkoPaatos2VaiheTilaManager.approve(projektiOdottaaHyvaksyntaa, UserFixture.hassuAdmin);

      const clearCall = saveProjektiWithoutLockingStub.getCalls().find((call) => "jatkoPaatos2Vaihe" in call.args[0]);
      expect(clearCall, "saveProjektiWithoutLocking should be called with jatkoPaatos2Vaihe: null").to.exist;
      expect(clearCall!.args[0]).to.eql({ oid: jatkoProjekti.oid, jatkoPaatos2Vaihe: null });
    });

    it("should restore jatkoPaatos2Vaihe draft from julkaisu when null (avaaAineistoMuokkaus)", async () => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "copyYllapitoFolder");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      const projektiWithNullDraft: DBProjekti = { ...jatkoProjekti, jatkoPaatos2Vaihe: undefined };
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(jatkoProjekti);

      await jatkoPaatos2VaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraft);

      const restoreCall = saveProjektiStub.getCalls().find((call) => call.args[0].jatkoPaatos2Vaihe !== undefined);
      expect(restoreCall, "saveProjekti should be called with a restored jatkoPaatos2Vaihe").to.exist;
      expect(restoreCall!.args[0].jatkoPaatos2Vaihe.aineistoMuokkaus).to.be.null;
      expect(restoreCall!.args[0].jatkoPaatos2Vaihe.uudelleenKuulutus).to.be.null;
    });

    it("should NOT restore jatkoPaatos2Vaihe when draft already exists (avaaAineistoMuokkaus)", async () => {
      MockDate.set("2022-06-08");
      sinon.stub(fileService, "copyYllapitoFolder");
      sinon.stub(projektiSchedulerService, "synchronizeProjektiFiles").resolves();
      sinon.stub(projektiSchedulerService, "updateProjektiSynchronizationSchedule").resolves();
      sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(jatkoProjekti);

      await jatkoPaatos2VaiheTilaManager.avaaAineistoMuokkaus(jatkoProjekti);

      expect(saveProjektiWithoutLockingStub.callCount).to.eql(0);
    });

    it("should throw when jatkoPaatos2Vaihe is null and there are no julkaisut", async () => {
      const projektiWithNullDraftAndNoJulkaisut: DBProjekti = {
        ...jatkoProjekti,
        jatkoPaatos2Vaihe: undefined,
        jatkoPaatos2VaiheJulkaisut: [],
      };
      await expect(jatkoPaatos2VaiheTilaManager.avaaAineistoMuokkaus(projektiWithNullDraftAndNoJulkaisut)).to.be.rejectedWith(
        "Ei julkaisua, josta palauttaa luonnos"
      );
    });

    it("should throw when jatkoPaatos2Vaihe is null (peruAineistoMuokkaus)", async () => {
      sinon.stub(fileService, "deleteProjektiFilesRecursively");
      const projektiWithNullDraft: DBProjekti = { ...jatkoProjekti, jatkoPaatos2Vaihe: undefined };
      await expect(jatkoPaatos2VaiheTilaManager.peruAineistoMuokkaus(projektiWithNullDraft)).to.be.rejectedWith(
        "Projektilla ei ole jatkoPaatos2Vaihetta"
      );
    });
  });
});
