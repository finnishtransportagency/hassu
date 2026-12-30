// Contains code generated or recommended by Amazon Q
import sinon from "sinon";
import { expect } from "chai";
import { UserFixture } from "../fixture/userFixture";
import { userService } from "../../src/user";
import { HyvaksymisEsityksenLahetyskohde, HyvaksymisTila } from "hassu-common/graphql/apiModel";
import { IllegalArgumentError } from "hassu-common/error";
import projektiDatabase from "../../src/HyvaksymisEsitys/dynamoKutsut";
import { emailClient } from "../../src/email/email";
import lahetaHyvaksymisEsitysAllekirjoittajalle from "../../src/HyvaksymisEsitys/actions/lahetaAllekirjoittajalle";
import * as validateVaiheOnAktiivinen from "../../src/HyvaksymisEsitys/validateVaiheOnAktiivinen";

const OID = "1.2.246.578.5.1.2978288874.2711575506";
const VERSIO = 1;

const baseProjekti = {
  oid: OID,
  versio: VERSIO,
  salt: "test-salt",
  velho: { nimi: "Testiprojekti" },
  kayttoOikeudet: [
    {
      kayttajatunnus: UserFixture.pekkaProjari.uid,
      tyyppi: "PROJEKTIPAALLIKKO" as const,
      email: "pekka@example.com",
      etunimi: "Pekka",
      sukunimi: "Projari",
      puhelinnumero: "0401234567",
    },
  ],
};

describe("lahetaHyvaksymisEsitysAllekirjoittajalle", () => {
  const userFixture = new UserFixture(userService);

  beforeEach(() => {
    userFixture.loginAs(UserFixture.pekkaProjari);
  });

  afterEach(() => {
    userFixture.logout();
    sinon.restore();
  });

  it("should send the link to signers by secure email and notify the editor separately", async () => {
    const projekti = {
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
        versio: 1,
        muokkaaja: UserFixture.pekkaProjari.uid,
        poistumisPaiva: "2099-01-01",
        allekirjoittajaVastaanottajat: [{ sahkoposti: "allekirjoittaja@example.com" }, { sahkoposti: "toinen@example.com" }],
      },
    };
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(projekti as any);
    const saveStub = sinon.stub(projektiDatabase, "tallennaJulkaistuHyvaksymisEsitysJaAsetaTilaHyvaksytyksi").resolves(VERSIO + 1);
    sinon.stub(validateVaiheOnAktiivinen, "validateVaiheOnAktiivinen").resolves();
    const sendTurvapostiStub = sinon.stub(emailClient, "sendTurvapostiEmail").resolves({
      accepted: ["allekirjoittaja@example.com.sec"],
      rejected: ["toinen@example.com.sec"],
      pending: [],
      messageId: "test-message",
      envelope: { from: "test@example.com", to: ["allekirjoittaja@example.com.sec", "toinen@example.com.sec"] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    const sendEmailStub = sinon.stub(emailClient, "sendEmail").resolves();

    const result = await lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO });

    expect(result).to.equal(OID);
    expect(sendTurvapostiStub.calledOnce).to.be.true;
    expect(sendEmailStub.calledOnce).to.be.true;

    const signerEmail = sendTurvapostiStub.firstCall.args[0];
    expect(signerEmail.to).to.deep.equal(["allekirjoittaja@example.com", "toinen@example.com"]);
    expect(signerEmail.cc).to.include("pekka@example.com");

    const editorEmail = sendEmailStub.firstCall.args[0];
    expect(editorEmail.to).to.equal("pekka@example.com");
    const recipients = saveStub.firstCall.args[0].julkaistuHyvaksymisEsitys.allekirjoittajaVastaanottajat;
    expect(recipients?.[0]).to.include({ sahkoposti: "allekirjoittaja@example.com", messageId: "test-message" });
    expect(recipients?.[0].lahetetty).to.be.a("string");
    expect(recipients?.[1]).to.include({ sahkoposti: "toinen@example.com", lahetysvirhe: true });
  });

  it("should throw if poistumisPaiva is missing", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
        versio: 1,
        muokkaaja: UserFixture.pekkaProjari.uid,
      },
    } as any);
    sinon.stub(validateVaiheOnAktiivinen, "validateVaiheOnAktiivinen").resolves();

    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO })).to.be.rejectedWith(
      IllegalArgumentError,
      "Hyv\u00e4ksymisesitykselt\u00e4 puuttuu poistumisp\u00e4iv\u00e4m\u00e4\u00e4r\u00e4"
    );
  });

  it("should throw if poistumisPaiva is in the past", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
        versio: 1,
        muokkaaja: UserFixture.pekkaProjari.uid,
        poistumisPaiva: "2020-01-01",
      },
    } as any);
    sinon.stub(validateVaiheOnAktiivinen, "validateVaiheOnAktiivinen").resolves();

    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO })).to.be.rejectedWith(
      IllegalArgumentError,
      "Hyv\u00e4ksymisesityksen poistumisp\u00e4iv\u00e4m\u00e4\u00e4r\u00e4 ei voi olla menneisyydess\u00e4"
    );
  });

  it("should throw if project is not in ODOTTAA_HYVAKSYNTAA state", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.MUOKKAUS,
        versio: 1,
        muokkaaja: UserFixture.pekkaProjari.uid,
      },
    } as any);

    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO })).to.be.rejectedWith(
      IllegalArgumentError,
      "Projektilla ei ole hyväksymistä odottavaa hyväksymisesitystä"
    );
  });

  it("should throw when the pending request is for Traficom", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        versio: 1,
        poistumisPaiva: "2099-01-01",
      },
    } as any);

    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO })).to.be.rejectedWith(
      IllegalArgumentError,
      "Hyväksymisesitys ei odota allekirjoittajan aineistolinkin hyväksyntää"
    );
  });

  it("should throw if user is not projektipaallikko", async () => {
    userFixture.logout();
    userFixture.loginAs(UserFixture.manuMuokkaaja);
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      muokattavaHyvaksymisEsitys: {
        tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        versio: 1,
        muokkaaja: UserFixture.pekkaProjari.uid,
      },
    } as any);

    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid: OID, versio: VERSIO })).to.be.rejectedWith(
      Error,
      "Et ole projektin omistaja"
    );
  });
});
