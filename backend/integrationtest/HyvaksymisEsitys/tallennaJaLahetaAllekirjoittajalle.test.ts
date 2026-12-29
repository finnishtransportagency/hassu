// Contains code generated or recommended by Amazon Q
import sinon from "sinon";
import { userService } from "../../src/user";
import TEST_HYVAKSYMISESITYS from "./TEST_HYVAKSYMISESITYS";
import { deleteYllapitoFiles, insertYllapitoFileToS3 } from "./util";
import { UserFixture } from "../../test/fixture/userFixture";
import { getProjektiFromDB, insertProjektiToDB, removeProjektiFromDB, setupLocalDatabase } from "../util/databaseUtil";
import { tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle } from "../../src/HyvaksymisEsitys/actions";
import { TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO } from "./TEST_HYVAKSYMISESITYS_INPUT";
import * as API from "hassu-common/graphql/apiModel";
import { expect } from "chai";
import { DBProjekti, DBVaylaUser } from "../../src/database/model";
import { IllegalAccessError, IllegalArgumentError } from "hassu-common/error";
import { DeepReadonly } from "hassu-common/specialTypes";
import { emailClient } from "../../src/email/email";
import { EmailOptions } from "../../src/email/model/emailOptions";
import SMTPTransport from "nodemailer/lib/smtp-transport";
import { ValidationError } from "yup";
import { parameters } from "../../src/aws/parameters";
import { SqsClient } from "../../src/HyvaksymisEsitys/aineistoHandling/sqsClient";

const oid = "Testi1";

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

// Allekirjoittaja-inputissa ei tarvita laskutustietoja eikä vastaanottajia, mutta allekirjoittajaVastaanottajat vaaditaan
const allekirjoittajaInput = {
  ...TEST_HYVAKSYMISESITYS_INPUT_NO_TIEDOSTO,
  laskutustiedot: undefined,
  vastaanottajat: undefined,
  allekirjoittajaVastaanottajat: [{ sahkoposti: "allekirjoittaja@sahkoposti.fi" }],
};

describe("Hyväksymisesityksen tallentaminen ja allekirjoittajalle lähettäminen", () => {
  const userFixture = new UserFixture(userService);
  setupLocalDatabase();
  let emailStub: sinon.SinonStub<[options: EmailOptions], Promise<SMTPTransport.SentMessageInfo | undefined>> | undefined;

  before(async () => {
    await deleteYllapitoFiles(`yllapito/tiedostot/projekti/${oid}/`);
    emailStub = sinon.stub(emailClient, "sendEmail");
    sinon.stub(parameters, "isAsianhallintaIntegrationEnabled").returns(Promise.resolve(false));
    sinon.stub(parameters, "isUspaIntegrationEnabled").returns(Promise.resolve(false));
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
    await deleteYllapitoFiles(`yllapito/tiedostot/projekti/${oid}`);
    await removeProjektiFromDB(oid);
    userFixture.logout();
    emailStub?.reset();
  });

  after(() => {
    sinon.reset();
    sinon.restore();
  });

  it("päivittää muokattavan hyväksymisesityksen tilan ODOTTAA_HYVAKSYNTAA", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: { ...TEST_HYVAKSYMISESITYS, tila: API.HyvaksymisTila.MUOKKAUS },
      aineistoHandledAt: "2022-01-02T03:00:00+02:00",
    };
    await insertProjektiToDB(projektiBefore);
    await tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle({ oid, versio: 2, muokattavaHyvaksymisEsitys: allekirjoittajaInput });
    const projektiAfter = await getProjektiFromDB(oid);
    expect(projektiAfter?.muokattavaHyvaksymisEsitys?.tila).to.eql(API.HyvaksymisTila.ODOTTAA_HYVAKSYNTAA);
  });

  it("lähettää sähköpostin projektipäällikölle uudella allekirjoittaja-aiheella", async () => {
    userFixture.loginAsAdmin();
    const projektiBefore: DeepReadonly<DBProjekti> = {
      ...getProjektiBase(),
      muokattavaHyvaksymisEsitys: {
        ...TEST_HYVAKSYMISESITYS,
        tila: API.HyvaksymisTila.MUOKKAUS,
        muokkaaja: muokkaajaAsVaylaDBUser.kayttajatunnus,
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

  it("onnistuu ilman laskutustietoja", async () => {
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
      muokattavaHyvaksymisEsitys: { ...allekirjoittajaInput, laskutustiedot: undefined },
    });
    await expect(kutsu).to.eventually.be.fulfilled;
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
