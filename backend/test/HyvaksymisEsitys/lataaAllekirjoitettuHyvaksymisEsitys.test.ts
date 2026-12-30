import sinon from "sinon";
import { expect } from "chai";
import * as API from "hassu-common/graphql/apiModel";
import { IllegalArgumentError } from "hassu-common/error";
import { UserFixture } from "../fixture/userFixture";
import { userService } from "../../src/user";
import projektiDatabase from "../../src/HyvaksymisEsitys/dynamoKutsut";
import * as persistFileModule from "../../src/HyvaksymisEsitys/s3Calls/persistFile";
import * as deleteFilesModule from "../../src/HyvaksymisEsitys/s3Calls/deleteFiles";
import * as validateVaiheOnAktiivinen from "../../src/HyvaksymisEsitys/validateVaiheOnAktiivinen";
import lataaAllekirjoitettuHyvaksymisEsitys from "../../src/HyvaksymisEsitys/actions/lataaAllekirjoitettuHyvaksymisEsitys";

const OID = "1.2.246.578.5.1.2978288874.2711575506";
const VERSIO = 2;

const baseProjekti = {
  oid: OID,
  versio: VERSIO,
  kayttoOikeudet: [
    {
      kayttajatunnus: UserFixture.pekkaProjari.uid,
      tyyppi: API.KayttajaTyyppi.PROJEKTIPAALLIKKO,
    },
  ],
  muokattavaHyvaksymisEsitys: {
    tila: API.HyvaksymisTila.HYVAKSYTTY,
    lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
    hyvaksymisEsitys: [{ uuid: "old-file", nimi: "hyvaksymisesitys.pdf" }],
  },
  julkaistuHyvaksymisEsitys: {
    lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
  },
};

describe("lataaAllekirjoitettuHyvaksymisEsitys", () => {
  const userFixture = new UserFixture(userService);

  beforeEach(() => {
    userFixture.loginAs(UserFixture.pekkaProjari);
  });

  afterEach(() => {
    userFixture.logout();
    sinon.restore();
  });

  it("saves the signed file without opening editing", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(baseProjekti as any);
    const saveStub = sinon.stub(projektiDatabase, "tallennaMuokattavaHyvaksymisEsitys").resolves(VERSIO + 1);
    const persistStub = sinon.stub(persistFileModule, "persistFile").resolves();
    sinon.stub(validateVaiheOnAktiivinen, "validateVaiheOnAktiivinen").resolves();

    await expect(
      lataaAllekirjoitettuHyvaksymisEsitys({
        oid: OID,
        versio: VERSIO,
        hyvaksymisEsitys: [
          { uuid: "old-file", nimi: "hyvaksymisesitys.pdf" },
          { uuid: "signed-file", nimi: "hyvaksymisesitys-allekirjoitettu.pdf", tiedosto: "uploads/signed-file" },
        ],
      })
    ).to.eventually.equal(OID);

    expect(persistStub.calledOnce).to.equal(true);
    const saved = saveStub.firstCall.args[0].muokattavaHyvaksymisEsitys;
    expect(saved.tila).to.equal(API.HyvaksymisTila.HYVAKSYTTY);
    expect(saved.lahetyskohde).to.equal(API.HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA);
    expect(saved.hyvaksymisEsitys?.map(({ uuid }) => uuid)).to.deep.equal(["old-file", "signed-file"]);
  });

  it("rejects uploads before the signer link has been approved", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves({
      ...baseProjekti,
      julkaistuHyvaksymisEsitys: { lahetyskohde: API.HyvaksymisEsityksenLahetyskohde.TRAFICOM },
    } as any);

    await expect(
      lataaAllekirjoitettuHyvaksymisEsitys({
        oid: OID,
        versio: VERSIO,
        hyvaksymisEsitys: [{ uuid: "signed-file", nimi: "allekirjoitettu.pdf", tiedosto: "uploads/signed-file" }],
      })
    ).to.be.rejectedWith(IllegalArgumentError);
  });

  it("saves removal of an existing file without opening editing", async () => {
    sinon.stub(projektiDatabase, "loadProjektiByOid").resolves(baseProjekti as any);
    const saveStub = sinon.stub(projektiDatabase, "tallennaMuokattavaHyvaksymisEsitys").resolves(VERSIO + 1);
    const deleteStub = sinon.stub(deleteFilesModule, "deleteFilesUnderSpecifiedVaihe").resolves();
    sinon.stub(validateVaiheOnAktiivinen, "validateVaiheOnAktiivinen").resolves();

    await lataaAllekirjoitettuHyvaksymisEsitys({ oid: OID, versio: VERSIO, hyvaksymisEsitys: [] });
    expect(deleteStub.calledOnce).to.equal(true);
    expect(saveStub.firstCall.args[0].muokattavaHyvaksymisEsitys).to.include({ tila: API.HyvaksymisTila.HYVAKSYTTY });
    expect(saveStub.firstCall.args[0].muokattavaHyvaksymisEsitys.hyvaksymisEsitys).to.deep.equal([]);
  });
});
