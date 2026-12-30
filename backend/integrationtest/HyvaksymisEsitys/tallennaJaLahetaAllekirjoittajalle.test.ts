// Contains code generated or recommended by Amazon Q
import sinon from "sinon";
import { userService } from "../../src/user";
import TEST_HYVAKSYMISESITYS, { TEST_HYVAKSYMISESITYS_FILES } from "./TEST_HYVAKSYMISESITYS";
import { deleteYllapitoFiles, getYllapitoFilesUnderPath, insertYllapitoFileToS3 } from "./util";
import { UserFixture } from "../../test/fixture/userFixture";
import { getProjektiFromDB, insertProjektiToDB, removeProjektiFromDB, setupLocalDatabase } from "../util/databaseUtil";
import {
  hyvaksyHyvaksymisEsitys,
  avaaHyvaksymisEsityksenMuokkaus,
  suljeHyvaksymisEsityksenMuokkaus,
  tallennaHyvaksymisEsitys,
  haeHyvaksymisEsityksenTiedot,
  lahetaHyvaksymisEsitysAllekirjoittajalle,
  lataaAllekirjoitettuHyvaksymisEsitys,
  palautaHyvaksymisEsitys,
  tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle,
  tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi,
  lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi,
} from "../../src/HyvaksymisEsitys/actions";
import { TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO } from "./TEST_HYVAKSYMISESITYS_INPUT";
import * as API from "hassu-common/graphql/apiModel";
import { expect } from "chai";
import { DBProjekti, DBVaylaUser } from "../../src/database/model";
import { IllegalAccessError, IllegalArgumentError, SimultaneousUpdateError } from "hassu-common/error";
import { DeepReadonly } from "hassu-common/specialTypes";
import { emailClient } from "../../src/email/email";
import { EmailOptions } from "../../src/email/model/emailOptions";
import SMTPTransport from "nodemailer/lib/smtp-transport";
import { ValidationError } from "yup";
import { parameters } from "../../src/aws/parameters";
import { SqsClient } from "../../src/HyvaksymisEsitys/aineistoHandling/sqsClient";
import { randomUUID } from "crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client } from "../../src/aws/client";
import { config } from "../../src/config";
import { asianhallintaService } from "../../src/asianhallinta/asianhallintaService";

const oid = `Testi-allekirjoittaja-${randomUUID()}`;
const signedFileKey = `${oid}/allekirjoitettu.pdf`;
const signedAttachmentKey = `${oid}/allekirjoitettu-liite.pdf`;

const projari = UserFixture.pekkaProjari;
const projariAsVaylaDBUser: DBVaylaUser = {
  kayttajatunnus: projari.uid!,
  tyyppi: API.KayttajaTyyppi.PROJEKTIPAALLIKKO,
  etunimi: "Pekka",
  sukunimi: "Projari",
  email: "pekka.projari@vayla.fi",
  organisaatio: "Väylävirasto",
  puhelinnumero: "029123123",
};
const muokkaaja = UserFixture.manuMuokkaaja;
const muokkaajaAsVaylaDBUser: DBVaylaUser = {
  kayttajatunnus: muokkaaja.uid!,
  email: "namu.muokkaaja@vayla.fi",
  etunimi: "Manu",
  sukunimi: "Muokkaaja",
  organisaatio: "Väylävirasto",
  puhelinnumero: "029123123",
};

const getProjektiBase: () => DeepReadonly<DBProjekti> = () => ({
  oid,
  versio: 2,
  kayttoOikeudet: [projariAsVaylaDBUser, muokkaajaAsVaylaDBUser],
  vuorovaikutusKierros: { tila: API.VuorovaikutusKierrosTila.MIGROITU, vuorovaikutusNumero: 1 },
  asianhallinta: { inaktiivinen: true },
  euRahoitus: false,
  kielitiedot: { ensisijainenKieli: API.Kieli.SUOMI },
  velho: {
    nimi: "Projektin nimi",
    asiatunnusVayla: "asiatunnusVayla",
    suunnittelustaVastaavaViranomainen: API.SuunnittelustaVastaavaViranomainen.VAYLAVIRASTO,
    kunnat: [91, 92],
  },
});

const allekirjoittajaInput = {
  ...TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
  allekirjoittajaVastaanottajat: [{ sahkoposti: "allekirjoittaja@sahkoposti.fi" }],
};

describe("Hyväksymisesityksen tallentaminen ja allekirjoittajalle lähettäminen", () => {
  const userFixture = new UserFixture(userService);
  setupLocalDatabase();
  let emailStub: sinon.SinonStub<[options: EmailOptions], Promise<SMTPTransport.SentMessageInfo | undefined>> | undefined;
  let turvapostiStub: sinon.SinonStub<[options: EmailOptions], Promise<SMTPTransport.SentMessageInfo | undefined>> | undefined;

  before(async () => {
    await deleteYllapitoFiles(`yllapito/tiedostot/projekti/${oid}/`);
    emailStub = sinon.stub(emailClient, "sendEmail");
    turvapostiStub = sinon.stub(emailClient, "sendTurvapostiEmail");
    sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").returns(Promise.resolve(false));
    sinon.stub(parameters, "isUspaIntegrationEnabled").returns(Promise.resolve(false));
    sinon.stub(parameters, "getAshaBaseUrl").resolves("https://example.com");
    sinon.stub(SqsClient, "addEventToSqsQueue");
  });

  beforeEach(async () => {
    await Promise.all(
      [{ path: "suunnitelma/suunnitelma_aoa_.png" }].map(async ({ path }) => {
        const fullpath = `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`;
        await insertYllapitoFileToS3(fullpath);
      })
    );
  });

  afterEach(async () => {
    await deleteYllapitoFiles(`yllapito/tiedostot/projekti/${oid}/`);
    await getS3Client().send(new DeleteObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey }));
    await getS3Client().send(new DeleteObjectCommand({ Bucket: config.uploadBucketName, Key: signedAttachmentKey }));
    await removeProjektiFromDB(oid);
    userFixture.logout();
    emailStub?.reset();
    turvapostiStub?.reset();
  });

  after(() => {
    sinon.reset();
    sinon.restore();
  });

  describe("Tallennetun esityksen lähettäminen lukutilasta", () => {
    const getValmisProjekti = (): DeepReadonly<DBProjekti> => ({
      ...getProjektiBase(),
      julkaistuHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        poistumisPaiva: "2033-01-01",
        hyvaksymisPaiva: "2026-01-01",
        lisatiedot: "Julkaistut tiedot",
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      },
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        tila: API.HyvaksymisTila.HYVAKSYTTY,
        lisatiedot: "Ei näytetä lukutilassa",
        hyvaksymisEsitys: [
          ...(TEST_HYVAKSYMISESITYS.hyvaksymisEsitys ?? []),
          { uuid: "liite", nimi: "liite.pdf", lisatty: "2022-01-02T02:00:00+02:00" },
        ],
      },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });

    it("lähettää lukutilassa näytetyt tiedot projektipäällikön hyväksyttäväksi", async () => {
      userFixture.loginAs(muokkaaja);
      await insertProjektiToDB(getValmisProjekti());
      await lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 });
      const projekti = await getProjektiFromDB(oid);
      expect(projekti?.muokattavaHyvaksymisEsitys).to.include({
        tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        lisatiedot: "Julkaistut tiedot",
      });
      expect(projekti?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys).to.have.length(2);
      expect(projekti?.julkaistuHyvaksymisEsitys?.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
      expect(emailStub?.firstCall.firstArg.to).to.eql(["pekka.projari@vayla.fi"]);
      expect(turvapostiStub?.called).to.equal(false);
    });

    for (const tiedostoja of [0, 1]) {
      it(`ei lähetä, jos tiedostoja on ${tiedostoja}`, async () => {
        userFixture.loginAs(muokkaaja);
        const projekti = getValmisProjekti();
        await insertProjektiToDB({
          ...projekti,
          muokattavaHyvaksymisEsitys: {
            ...projekti.muokattavaHyvaksymisEsitys!,
            hyvaksymisEsitys: projekti.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys?.slice(0, tiedostoja),
          },
        });
        await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 })).to.be.rejectedWith(ValidationError);
        expect((await getProjektiFromDB(oid))?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
      });
    }

    for (const kentta of ["vastaanottajat", "laskutustiedot"] as const) {
      it(`ei lähetä ilman tallennettuja tietoja: ${kentta}`, async () => {
        userFixture.loginAs(muokkaaja);
        const projekti = getValmisProjekti();
        await insertProjektiToDB({
          ...projekti,
          julkaistuHyvaksymisEsitys: { ...projekti.julkaistuHyvaksymisEsitys!, [kentta]: null },
        });
        await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 })).to.be.rejectedWith(ValidationError);
        expect((await getProjektiFromDB(oid))?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
      });
    }

    it("ei salli lähetystä ilman muokkausoikeutta", async () => {
      userFixture.loginAs(muokkaaja);
      await insertProjektiToDB({ ...getValmisProjekti(), kayttoOikeudet: [projariAsVaylaDBUser] });
      await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 })).to.be.rejectedWith(IllegalAccessError);
    });

    it("ei salli lähetystä vanhalla versiolla tai väärästä tilasta", async () => {
      userFixture.loginAs(muokkaaja);
      const projekti = getValmisProjekti();
      await insertProjektiToDB(projekti);
      await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 1 })).to.be.rejectedWith(SimultaneousUpdateError);
      await insertProjektiToDB({
        ...projekti,
        muokattavaHyvaksymisEsitys: { ...projekti.muokattavaHyvaksymisEsitys!, tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA },
      });
      await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 })).to.be.rejectedWith(IllegalArgumentError);
    });

    it("ei salli lukutilalähetystä, jos julkaistu esitys ei ole allekirjoittajalle", async () => {
      userFixture.loginAs(muokkaaja);
      const projekti = getValmisProjekti();
      await insertProjektiToDB({
        ...projekti,
        julkaistuHyvaksymisEsitys: {
          ...projekti.julkaistuHyvaksymisEsitys!,
          lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        },
      });
      await expect(lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 2 })).to.be.rejectedWith(IllegalArgumentError);
    });

    it("säilyttää suoran Traficom-polun ilman allekirjoittajajulkaisua", async () => {
      userFixture.loginAs(muokkaaja);
      await insertProjektiToDB({
        ...getProjektiBase(),
        muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
        aineistoHandledAt: "2022-01-02T03:00:00+02:00",
      });
      await tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi({
        oid,
        versio: 2,
        muokattavaHyvaksymisEsitys: TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
      });
      const projekti = await getProjektiFromDB(oid);
      expect(projekti?.muokattavaHyvaksymisEsitys).to.include({
        tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
      });
      expect(projekti?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys).to.have.length(1);
    });
  });

  it("lähettää tiedostot lukutilasta ensin projektipäällikön hyväksyttäväksi ja vasta sitten Traficomiin", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      salt: "test-salt",
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });
    await Promise.all(
      TEST_HYVAKSYMISESITYS_FILES.map(({ path }) =>
        insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`)
      )
    );
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 2,
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
        allekirjoittajaVastaanottajat: [{ sahkoposti: "allekirjoittaja@sahkoposti.fi" }],
      },
    });
    userFixture.loginAs(projari);
    turvapostiStub?.onFirstCall().resolves({
      accepted: ["allekirjoittaja@sahkoposti.fi.sec"],
      rejected: [],
      pending: [],
      messageId: "signer-message",
      envelope: { from: "test@example.com", to: ["allekirjoittaja@sahkoposti.fi"] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    await lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio: 3 });
    await getS3Client().send(new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey, Body: "signed" }));
    await getS3Client().send(new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedAttachmentKey, Body: "attachment" }));
    userFixture.loginAs(muokkaaja);
    await lataaAllekirjoitettuHyvaksymisEsitys({
      oid,
      versio: 4,
      hyvaksymisEsitys: [
        { uuid: "signed-file", nimi: "allekirjoitettu.pdf", tiedosto: signedFileKey },
        { uuid: "signed-attachment", nimi: "liite.pdf", tiedosto: signedAttachmentKey },
      ],
    });
    await lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio: 5 });
    const odottaa = await getProjektiFromDB(oid);
    expect(odottaa?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA);
    expect(odottaa?.julkaistuHyvaksymisEsitys?.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
    expect(turvapostiStub?.calledOnce).to.equal(true);
    userFixture.loginAs(projari);
    turvapostiStub?.onSecondCall().resolves({
      accepted: ["vastaanottaja@sahkoposti.fi.sec"],
      rejected: [],
      pending: [],
      messageId: "traficom-message",
      envelope: { from: "test@example.com", to: ["vastaanottaja@sahkoposti.fi"] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    const asianhallintaStub = sinon.stub(asianhallintaService, "saveAndEnqueueSynchronization").resolves();
    await hyvaksyHyvaksymisEsitys({ oid, versio: 6 });
    expect((await getProjektiFromDB(oid))?.julkaistuHyvaksymisEsitys?.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.TRAFICOM);
    expect(turvapostiStub?.secondCall.firstArg.attachments).to.have.length(2);
    expect(turvapostiStub?.secondCall.firstArg.attachments).not.to.include(undefined);
    asianhallintaStub.restore();
  });

  it("päivittää muokattavan hyväksymisesityksen tilan ODOTTAA_HYVAKSYNTAA", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, hyvaksymisEsitys: [], tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 2,
      muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, hyvaksymisEsitys: [] },
    });
    const projektiAfter = await getProjektiFromDB(oid);
    expect(projektiAfter?.muokattavaHyvaksymisEsitys?.tila).to.eql(API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA);
    expect(projektiAfter?.muokattavaHyvaksymisEsitys?.lahetyskohde).to.eql(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
  });

  it("lähettää sähköpostin projektipäällikölle uudella allekirjoittaja-aiheella", async () => {
    userFixture.loginAs(muokkaaja);
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        tila: API.HyvaksymisTila.MUOKKAUS,
        muokkaaja: projariAsVaylaDBUser.kayttajatunnus,
      },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    expect(emailStub?.firstCall).to.exist;
    const firstArgs = emailStub?.firstCall.firstArg as EmailOptions;
    expect(firstArgs.to).to.eql(["pekka.projari@vayla.fi"]);
    expect(firstArgs.subject).to.include("aineistolinkin lähettäminen allekirjoittajalle");
    expect(firstArgs.text).to.include("Manu Muokkaaja on lähettämässä");
  });

  it("ei onnistu jos allekirjoittajaVastaanottajat on tyhjä", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    const kutsu = tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 2,
      muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, allekirjoittajaVastaanottajat: [] },
    });
    await expect(kutsu).to.eventually.be.rejectedWith(ValidationError);
  });

  it("ei onnistu jos allekirjoittajaVastaanottajat puuttuu", async () => {
    userFixture.loginAsAdmin();
    await insertProjektiToDB({
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });
    await expect(
      tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
        oid,
        versio: 2,
        muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, allekirjoittajaVastaanottajat: undefined },
      })
    ).to.be.rejectedWith(ValidationError);
  });

  it("ei onnistu jos allekirjoittajaVastaanottajan sähköposti on virheellinen", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    const kutsu = tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 2,
      muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, allekirjoittajaVastaanottajat: [{ sahkoposti: "ei-validi" }] },
    });
    await expect(kutsu).to.eventually.be.rejectedWith(ValidationError, "Virheellinen sähköpostiosoite");
  });

  it("ei lähetä allekirjoittajalle ilman Traficom-lähetyksen laskutustietoja ja vastaanottajaa", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    for (const muutos of [
      { laskutustiedot: undefined },
      { laskutustiedot: { ...allekirjoittajaInput.laskutustiedot!, ovtTunnus: "" } },
      { laskutustiedot: { ...allekirjoittajaInput.laskutustiedot!, verkkolaskuoperaattorinTunnus: "" } },
      { laskutustiedot: { ...allekirjoittajaInput.laskutustiedot!, viitetieto: "" } },
      { vastaanottajat: undefined },
      { vastaanottajat: [] },
      { vastaanottajat: [{ sahkoposti: "virheellinen" }] },
    ]) {
      await expect(
        tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
          oid,
          versio: 2,
          muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, ...muutos },
        })
      ).to.be.rejectedWith(ValidationError);
    }
    const projekti = await getProjektiFromDB(oid);
    expect(projekti?.versio).to.equal(2);
    expect(projekti?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.MUOKKAUS);
    expect(emailStub?.called).to.equal(false);
  });

  it("palauttaa muokkauksen alkaessa tallennetut tiedostot myös luonnoksen muuttamisen jälkeen", async () => {
    userFixture.loginAs(muokkaaja);
    const julkaistu = {
      ...TEST_HYVAKSYMISESITYS,
      poistumisPaiva: "2033-01-01",
      hyvaksymisPaiva: "2026-01-01",
      lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      lisatiedot: "Julkaistut lisätiedot",
    };
    await insertProjektiToDB({
      ...getProjektiBase(),
      salt: "test-salt",
      julkaistuHyvaksymisEsitys: julkaistu,
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.HYVAKSYTTY },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });

    for (const { path } of TEST_HYVAKSYMISESITYS_FILES) {
      await insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesitys/${path}`);
      await insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`);
    }
    await getS3Client().send(
      new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey, Body: "alkuperäinen allekirjoitettu" })
    );
    const alkuperainen = {
      uuid: "signed-file",
      nimi: "allekirjoitettu.pdf",
      tiedosto: signedFileKey,
    };
    await lataaAllekirjoitettuHyvaksymisEsitys({
      oid,
      versio: 2,
      hyvaksymisEsitys: [...(TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO.hyvaksymisEsitys ?? []), alkuperainen],
    });
    const ennenMuokkausta = await getProjektiFromDB(oid);
    await avaaHyvaksymisEsityksenMuokkaus({ oid, versio: 3 });
    const avattu = await getProjektiFromDB(oid);
    expect(avattu?.hyvaksymisEsityksenTiedostojenPalautuspiste?.tiedostot).to.deep.equal(
      ennenMuokkausta?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys
    );

    await getS3Client().send(new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey, Body: "uusi tiedosto" }));
    await tallennaHyvaksymisEsitys({
      oid,
      versio: 4,
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
        lisatiedot: "Muokkauksessa muutettu",
        hyvaksymisEsitys: [{ ...alkuperainen, uuid: "replacement" }],
      },
    });
    await expect(suljeHyvaksymisEsityksenMuokkaus({ oid, versio: 4 })).to.be.rejectedWith(SimultaneousUpdateError);
    const muokattu = await getS3Client().send(
      new GetObjectCommand({
        Bucket: config.yllapitoBucketName,
        Key: `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/hyvaksymisEsitys/allekirjoitettu.pdf`,
      })
    );
    expect(await muokattu.Body?.transformToString()).to.equal("uusi tiedosto");
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 5,
      muokattavaHyvaksymisEsitys: {
        ...allekirjoittajaInput,
        hyvaksymisEsitys: [{ uuid: "replacement", nimi: "allekirjoitettu.pdf" }],
      },
    });
    userFixture.loginAs(projari);
    await palautaHyvaksymisEsitys({ oid, versio: 6, syy: "Täydennä" });
    userFixture.loginAs(muokkaaja);
    await suljeHyvaksymisEsityksenMuokkaus({ oid, versio: 7 });
    const suljettu = await getProjektiFromDB(oid);
    expect(suljettu?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(suljettu?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys).to.deep.equal(
      ennenMuokkausta?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys
    );
    expect(suljettu?.muokattavaHyvaksymisEsitys?.lisatiedot).to.equal("Julkaistut lisätiedot");
    expect(suljettu?.julkaistuHyvaksymisEsitys).to.deep.equal(ennenMuokkausta?.julkaistuHyvaksymisEsitys);
    expect(suljettu?.hyvaksymisEsityksenTiedostojenPalautuspiste).to.be.undefined;
    const palautettu = await getS3Client().send(
      new GetObjectCommand({
        Bucket: config.yllapitoBucketName,
        Key: `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/hyvaksymisEsitys/allekirjoitettu.pdf`,
      })
    );
    expect(await palautettu.Body?.transformToString()).to.equal("alkuperäinen allekirjoitettu");
    expect(await getYllapitoFilesUnderPath(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesityksen_palautuspisteet/`)).to.be.empty;
    const lukutila = await haeHyvaksymisEsityksenTiedot(oid);
    expect(lukutila.hyvaksymisEsitys?.hyvaksymisEsitys?.map(({ uuid }) => uuid)).to.deep.equal(["hyvaksymis-esitys-uuid", "signed-file"]);
  });

  it("säilyttää jo muokkaustilassa olleen esityksen tiedostot, jos palautuspistettä ei ole", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      julkaistuHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        poistumisPaiva: "2033-01-01",
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      },
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
    });
    for (const { path } of TEST_HYVAKSYMISESITYS_FILES) {
      await insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesitys/${path}`);
      await insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`);
    }
    await suljeHyvaksymisEsityksenMuokkaus({ oid, versio: 2 });
    expect((await getProjektiFromDB(oid))?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys).to.deep.equal(
      TEST_HYVAKSYMISESITYS.hyvaksymisEsitys
    );
    expect(
      await getYllapitoFilesUnderPath(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/hyvaksymisEsitys/`)
    ).to.have.length(1);
  });

  it("palauttaa tyhjän tiedostolistan, jos muokkauksen alkaessa tiedostoja ei ollut", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      julkaistuHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        poistumisPaiva: "2033-01-01",
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      },
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, hyvaksymisEsitys: [], tila: API.HyvaksymisTila.HYVAKSYTTY },
    });
    for (const { path } of TEST_HYVAKSYMISESITYS_FILES) {
      await insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesitys/${path}`);
    }
    await avaaHyvaksymisEsityksenMuokkaus({ oid, versio: 2 });
    await suljeHyvaksymisEsityksenMuokkaus({ oid, versio: 3 });
    expect((await getProjektiFromDB(oid))?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys).to.deep.equal([]);
  });

  it("tallentaa allekirjoitetut tiedostot lukutilassa ja avaa muokkauksen erikseen", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      salt: "test-salt",
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });
    await Promise.all(
      TEST_HYVAKSYMISESITYS_FILES.map(({ path }) =>
        insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`)
      )
    );
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });

    userFixture.loginAs(projari);
    await expect(hyvaksyHyvaksymisEsitys({ oid, versio: 3 })).to.be.rejectedWith(
      IllegalArgumentError,
      "Hyväksymisesitys odottaa allekirjoittajan aineistolinkin hyväksyntää"
    );
    turvapostiStub?.onFirstCall().resolves({
      accepted: ["allekirjoittaja@sahkoposti.fi.sec"],
      rejected: [],
      pending: [],
      messageId: "test-message",
      envelope: { from: "test@example.com", to: ["allekirjoittaja@sahkoposti.fi"] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    await lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio: 3 });
    expect(turvapostiStub?.firstCall.firstArg.to).to.eql(["allekirjoittaja@sahkoposti.fi"]);
    const approved = await getProjektiFromDB(oid);
    expect(approved?.versio).to.equal(4);
    expect(approved?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(approved?.julkaistuHyvaksymisEsitys?.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
    expect(approved?.julkaistuHyvaksymisEsitys?.allekirjoittajaVastaanottajat?.[0]).to.include({
      sahkoposti: "allekirjoittaja@sahkoposti.fi",
      messageId: "test-message",
    });
    expect(approved?.julkaistuHyvaksymisEsitys?.allekirjoittajaVastaanottajat?.[0].lahetetty).to.be.a("string");
    const publishedPrefix = `yllapito/tiedostot/projekti/${oid}/hyvaksymisesitys/`;
    const publishedFiles = await getYllapitoFilesUnderPath(publishedPrefix);
    expect(publishedFiles).to.have.length(TEST_HYVAKSYMISESITYS_FILES.length);

    await getS3Client().send(
      new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey, Body: "signed", ContentType: "application/pdf" })
    );
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: config.uploadBucketName,
        Key: signedAttachmentKey,
        Body: "attachment",
        ContentType: "application/pdf",
      })
    );
    userFixture.loginAs(muokkaaja);
    await lataaAllekirjoitettuHyvaksymisEsitys({
      oid,
      versio: 4,
      hyvaksymisEsitys: [{ uuid: "signed-file", nimi: "allekirjoitettu.pdf", tiedosto: signedFileKey }],
    });
    const firstUpload = await haeHyvaksymisEsityksenTiedot(oid);
    expect(firstUpload.hyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(firstUpload.hyvaksymisEsitys?.hyvaksymisEsitys?.map(({ uuid }) => uuid)).to.deep.equal(["signed-file"]);
    expect(firstUpload.hyvaksymisEsitys?.hyvaksymisEsitys?.[0].tiedosto).to.equal(
      `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/hyvaksymisEsitys/allekirjoitettu.pdf`
    );
    await lataaAllekirjoitettuHyvaksymisEsitys({
      oid,
      versio: 5,
      hyvaksymisEsitys: [
        { uuid: "signed-file", nimi: "allekirjoitettu.pdf" },
        { uuid: "signed-attachment", nimi: "allekirjoitettu-liite.pdf", tiedosto: signedAttachmentKey },
      ],
    });
    const updated = await getProjektiFromDB(oid);
    expect(updated?.versio).to.equal(6);
    expect(updated?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(updated?.muokattavaHyvaksymisEsitys?.hyvaksymisEsitys?.map(({ uuid }) => uuid)).to.deep.equal([
      "signed-file",
      "signed-attachment",
    ]);
    expect(updated?.julkaistuHyvaksymisEsitys).to.deep.equal(approved?.julkaistuHyvaksymisEsitys);
    expect(await getYllapitoFilesUnderPath(publishedPrefix)).to.deep.equal(publishedFiles);
    const editableFiles = await getYllapitoFilesUnderPath(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/`);
    expect(editableFiles).to.include(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/hyvaksymisEsitys/allekirjoitettu.pdf`);
    expect(editableFiles).not.to.include(
      `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${TEST_HYVAKSYMISESITYS_FILES[0].path}`
    );
    expect(editableFiles).to.include(
      `yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${TEST_HYVAKSYMISESITYS_FILES[1].path}`
    );
    expect((await haeHyvaksymisEsityksenTiedot(oid)).hyvaksymisEsitys?.hyvaksymisEsitys).to.have.length(2);
    await avaaHyvaksymisEsityksenMuokkaus({ oid, versio: 6 });
    expect((await getProjektiFromDB(oid))?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.MUOKKAUS);
    const traficomiin = {
      ...TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
      hyvaksymisEsitys: [
        { uuid: "signed-file", nimi: "allekirjoitettu.pdf" },
        { uuid: "signed-attachment", nimi: "allekirjoitettu-liite.pdf" },
      ],
    };
    for (const tiedostot of [[], traficomiin.hyvaksymisEsitys.slice(0, 1)]) {
      await expect(
        tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi({
          oid,
          versio: 7,
          muokattavaHyvaksymisEsitys: { ...traficomiin, hyvaksymisEsitys: tiedostot },
        })
      ).to.be.rejectedWith(ValidationError, "Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa.");
      expect((await getProjektiFromDB(oid))?.versio).to.equal(7);
    }
    await expect(
      tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi({
        oid,
        versio: 7,
        muokattavaHyvaksymisEsitys: { ...traficomiin, vastaanottajat: [] },
      })
    ).to.be.rejectedWith(ValidationError);
    await expect(
      tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi({
        oid,
        versio: 7,
        muokattavaHyvaksymisEsitys: { ...traficomiin, vastaanottajat: [{ sahkoposti: "virheellinen" }] },
      })
    ).to.be.rejectedWith(ValidationError);
    await tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi({ oid, versio: 7, muokattavaHyvaksymisEsitys: traficomiin });
    const pendingTraficom = await getProjektiFromDB(oid);
    expect(pendingTraficom?.versio).to.equal(8);
    expect(pendingTraficom?.muokattavaHyvaksymisEsitys).to.include({
      tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
      lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
    });
    userFixture.loginAs(projari);
    await expect(lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio: 8 })).to.be.rejectedWith(
      IllegalArgumentError,
      "Hyväksymisesitys ei odota allekirjoittajan aineistolinkin hyväksyntää"
    );
    turvapostiStub?.onSecondCall().resolves({
      accepted: ["vastaanottaja@sahkoposti.fi.sec"],
      rejected: [],
      pending: [],
      messageId: "traficom-message",
      envelope: { from: "test@example.com", to: ["vastaanottaja@sahkoposti.fi"] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    const asianhallintaStub = sinon.stub(asianhallintaService, "saveAndEnqueueSynchronization").resolves();
    await hyvaksyHyvaksymisEsitys({ oid, versio: 8 });
    const sentToTraficom = await getProjektiFromDB(oid);
    expect(sentToTraficom?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(sentToTraficom?.julkaistuHyvaksymisEsitys?.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.TRAFICOM);
    expect(sentToTraficom?.hyvaksymisEsityksenTiedostojenPalautuspiste).to.be.undefined;
    expect(await getYllapitoFilesUnderPath(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesityksen_palautuspisteet/`)).to.be.empty;
    expect(turvapostiStub?.secondCall.firstArg.attachments).to.have.length(2);
    expect(turvapostiStub?.secondCall.firstArg.attachments).not.to.include(undefined);
    asianhallintaStub.restore();
  });

  it("ei hyväksy Traficom-lähetystä, jos tiedostoja on alle kaksi", async () => {
    userFixture.loginAs(projari);
    for (const tiedostot of [[], TEST_HYVAKSYMISESITYS.hyvaksymisEsitys ?? []]) {
      await insertProjektiToDB({
        ...getProjektiBase(),
        julkaistuHyvaksymisEsitys: {
          ...TEST_HYVAKSYMISESITYS,
          hyvaksymisPaiva: "2026-01-01",
          hyvaksyja: projariAsVaylaDBUser.kayttajatunnus,
          lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
        },
        muokattavaHyvaksymisEsitys: {
          ...TEST_HYVAKSYMISESITYS,
          hyvaksymisEsitys: tiedostot,
          tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
          lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        },
      });
      await expect(hyvaksyHyvaksymisEsitys({ oid, versio: 2 })).to.be.rejectedWith(
        IllegalArgumentError,
        "Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa."
      );
      expect((await getProjektiFromDB(oid))?.versio).to.equal(2);
      expect(emailStub?.callCount).to.equal(0);
    }
  });

  it("lähettää päivityksen uudelle hyväksyntäkierrokselle muuttamatta aiemmin julkaistua aineistoa ennen hyväksyntää", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      salt: "test-salt",
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });
    await Promise.all(
      TEST_HYVAKSYMISESITYS_FILES.map(({ path }) =>
        insertYllapitoFileToS3(`yllapito/tiedostot/projekti/${oid}/muokattava_hyvaksymisesitys/${path}`)
      )
    );
    expect((await haeHyvaksymisEsityksenTiedot(oid)).julkaistunLahetyskohde).to.be.undefined;

    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    userFixture.loginAs(projari);
    const accepted = (address: string, messageId: string): SMTPTransport.SentMessageInfo => ({
      accepted: [`${address}.sec`],
      rejected: [],
      pending: [],
      messageId,
      envelope: { from: "test@example.com", to: [address] },
      response: "OK",
      envelopeTime: 0,
      messageTime: 0,
      messageSize: 0,
    });
    turvapostiStub?.onFirstCall().resolves(accepted("allekirjoittaja@sahkoposti.fi", "first-message"));
    await lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio: 3 });
    const firstPublished = (await getProjektiFromDB(oid))?.julkaistuHyvaksymisEsitys;
    expect(firstPublished?.allekirjoittajaVastaanottajat?.[0].messageId).to.equal("first-message");
    const publishedPrefix = `yllapito/tiedostot/projekti/${oid}/hyvaksymisesitys/`;
    const firstPublishedFiles = await getYllapitoFilesUnderPath(publishedPrefix);

    await getS3Client().send(
      new PutObjectCommand({ Bucket: config.uploadBucketName, Key: signedFileKey, Body: "signed", ContentType: "application/pdf" })
    );
    userFixture.loginAs(muokkaaja);
    await lataaAllekirjoitettuHyvaksymisEsitys({
      oid,
      versio: 4,
      hyvaksymisEsitys: [{ uuid: "signed-file", nimi: "allekirjoitettu.pdf", tiedosto: signedFileKey }],
    });
    expect((await haeHyvaksymisEsityksenTiedot(oid)).julkaistunLahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
    await avaaHyvaksymisEsityksenMuokkaus({ oid, versio: 5 });
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({
      oid,
      versio: 6,
      muokattavaHyvaksymisEsitys: {
        ...allekirjoittajaInput,
        hyvaksymisEsitys: [{ uuid: "signed-file", nimi: "allekirjoitettu.pdf" }],
        allekirjoittajaVastaanottajat: [{ sahkoposti: "uusi@sahkoposti.fi" }],
      },
    });
    const pending = await getProjektiFromDB(oid);
    expect(pending?.muokattavaHyvaksymisEsitys).to.include({
      tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
      lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
    });
    expect(pending?.julkaistuHyvaksymisEsitys).to.deep.equal(firstPublished);
    expect(await getYllapitoFilesUnderPath(publishedPrefix)).to.deep.equal(firstPublishedFiles);
    expect(emailStub?.getCall(2).firstArg.to).to.eql([projariAsVaylaDBUser.email]);
    expect(emailStub?.callCount).to.equal(3);

    userFixture.loginAs(projari);
    turvapostiStub?.onSecondCall().resolves(accepted("uusi@sahkoposti.fi", "update-message"));
    await lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio: 7 });
    const updated = await getProjektiFromDB(oid);
    expect(updated?.muokattavaHyvaksymisEsitys?.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(updated?.julkaistuHyvaksymisEsitys?.hyvaksymisEsitys?.map(({ uuid }) => uuid)).to.deep.equal(["signed-file"]);
    expect(updated?.hyvaksymisEsityksenTiedostojenPalautuspiste).to.be.undefined;
    expect(await getYllapitoFilesUnderPath(`yllapito/tiedostot/projekti/${oid}/hyvaksymisesityksen_palautuspisteet/`)).to.be.empty;
    expect(updated?.julkaistuHyvaksymisEsitys?.allekirjoittajaVastaanottajat?.[0]).to.include({
      sahkoposti: "uusi@sahkoposti.fi",
      messageId: "update-message",
    });
    expect(await getYllapitoFilesUnderPath(publishedPrefix)).to.include(`${publishedPrefix}hyvaksymisEsitys/allekirjoitettu.pdf`);
    expect(turvapostiStub?.secondCall.firstArg.to).to.eql(["uusi@sahkoposti.fi"]);
  });

  it("kertoo julkaistun Traficom-esityksen lähetyskohteen", async () => {
    userFixture.loginAsAdmin();
    await insertProjektiToDB({
      ...getProjektiBase(),
      salt: "test-salt",
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      julkaistuHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        hyvaksymisPaiva: "2022-01-01",
        hyvaksyja: "projariuid",
        poistumisPaiva: "2033-01-02",
        lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM,
      },
    });
    expect((await haeHyvaksymisEsityksenTiedot(oid)).julkaistunLahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.TRAFICOM);
  });

  it("palauttaa allekirjoittajapyynnön muokattavaksi ja ilmoittaa laatijalle", async () => {
    userFixture.loginAs(muokkaaja);
    await insertProjektiToDB({
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    });
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    userFixture.loginAs(projari);
    await palautaHyvaksymisEsitys({ oid, versio: 3, syy: "Täydennä aineistoa" });
    const returned = await getProjektiFromDB(oid);
    expect(returned?.versio).to.equal(4);
    expect(returned?.muokattavaHyvaksymisEsitys).to.include({
      tila: API.HyvaksymisTila.MUOKKAUS,
      lahetyskohde: null,
      palautusSyy: "Täydennä aineistoa",
    });
    expect(emailStub?.secondCall.firstArg.to).to.equal(muokkaajaAsVaylaDBUser.email);
    expect(emailStub?.secondCall.firstArg.text).to.include("Täydennä aineistoa");
  });

  it("ei onnistu henkilöltä, joka ei ole projektissa", async () => {
    userFixture.loginAs(muokkaaja);
    const { kayttoOikeudet: _ko, ...projekti } = getProjektiBase();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...projekti,
      kayttoOikeudet: [projariAsVaylaDBUser],
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    const kutsu = tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    await expect(kutsu).to.eventually.be.rejectedWith(IllegalAccessError);
  });

  it("ei onnistu, jos muokattava hyväksymisesitys odottaa hyväksyntää", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    const kutsu = tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    await expect(kutsu).to.eventually.be.rejectedWith(IllegalArgumentError);
  });

  it("ei onnistu, jos kaikki aineistot eivät ole valmiita", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        suunnitelma: [{ dokumenttiOid: "oid", nimi: "nimi.png", uuid: "uuid", lisatty: "2022-01-02T03:00:01+02:00" }],
        tila: API.HyvaksymisTila.MUOKKAUS,
      },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    const kutsu = tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    await expect(kutsu).to.eventually.be.rejectedWith(IllegalArgumentError);
  });
});
