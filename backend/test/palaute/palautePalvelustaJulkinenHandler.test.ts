// Contains code generated or recommended by Amazon Q
import { describe } from "mocha";
import * as sinon from "sinon";
import { expect } from "chai";
import { emailClient } from "../../src/email/email";
import { createAnnaPalautettaPalvelustaEmail } from "../../src/email/emailTemplates";
import { palautePalvelustaJulkinenHandler } from "../../src/palaute/palautePalvelustaJulkinenHandler";

describe("createAnnaPalautettaPalvelustaEmail", () => {
  it("includes arvosana in email text", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 4 });
    expect(email.text).to.include("4");
  });

  it("includes osaAlueet joined by comma", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 3, osaAlueet: ["Käytettävyys", "Sisältö"] });
    expect(email.text).to.include("Käytettävyys, Sisältö");
  });

  it("handles single osa-alue", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 5, osaAlueet: ["Käytettävyys"] });
    expect(email.text).to.include("Käytettävyys");
  });

  it("handles missing osaAlueet", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 2 });
    expect(email.text).to.not.include("undefined");
    expect(email.text).to.not.include("null");
  });

  it("handles null osaAlueet", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 2, osaAlueet: null });
    expect(email.text).to.not.include("undefined");
    expect(email.text).to.not.include("null");
  });

  it("includes tarkempi palaute", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 5, tarkempi: "Loistava palvelu" });
    expect(email.text).to.include("Loistava palvelu");
  });

  it("handles missing tarkempi", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 1 });
    expect(email.text).to.not.include("undefined");
    expect(email.text).to.not.include("null");
  });

  it("sends to correct recipient", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 3 });
    expect(email.to).to.equal("tuki.vayliensuunnittelu@vayla.fi");
  });

  it("has correct subject", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 3 });
    expect(email.subject).to.equal("Palvelua koskeva palaute");
  });

  it("matches snapshot with all fields", () => {
    const email = createAnnaPalautettaPalvelustaEmail({
      arvosana: 4,
      osaAlueet: ["Käytettävyys", "Sisältö"],
      tarkempi: "Loistava palvelu",
    });
    expect(email).toMatchSnapshot();
  });

  it("matches snapshot without optional fields", () => {
    const email = createAnnaPalautettaPalvelustaEmail({ arvosana: 2 });
    expect(email).toMatchSnapshot();
  });

  it("matches snapshot with Swedish osa-alueet", () => {
    const email = createAnnaPalautettaPalvelustaEmail({
      arvosana: 3,
      osaAlueet: ["Webbtjänstens användarvänlighet", "Hitta information eller planer"],
    });
    expect(email).toMatchSnapshot();
  });
});

describe("palautePalvelustaJulkinenHandler", () => {
  let sendEmailStub: sinon.SinonStub;

  beforeEach(() => {
    sendEmailStub = sinon.stub(emailClient, "sendEmail").resolves();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("calls sendEmail with correct content", async () => {
    await palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({
      palveluPalauteInput: { arvosana: 4, osaAlueet: ["Käytettävyys"], tarkempi: "Hyvä" },
    });

    sinon.assert.calledOnce(sendEmailStub);
    const emailOptions = sendEmailStub.firstCall.args[0];
    expect(emailOptions.to).to.equal("tuki.vayliensuunnittelu@vayla.fi");
    expect(emailOptions.text).to.include("4");
    expect(emailOptions.text).to.include("Käytettävyys");
    expect(emailOptions.text).to.include("Hyvä");
  });

  it("sends email with all osa-alueet", async () => {
    await palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({
      palveluPalauteInput: { arvosana: 3, osaAlueet: ["Käytettävyys", "Sisältö", "Toiminnallisuus"] },
    });

    const emailOptions = sendEmailStub.firstCall.args[0];
    expect(emailOptions.text).to.include("Käytettävyys, Sisältö, Toiminnallisuus");
  });

  it("sends email without osa-alueet when not provided", async () => {
    await palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({
      palveluPalauteInput: { arvosana: 5 },
    });

    sinon.assert.calledOnce(sendEmailStub);
    const emailOptions = sendEmailStub.firstCall.args[0];
    expect(emailOptions.text).to.not.include("undefined");
  });

  it("heittää virheen kun arvosana on 0", async () => {
    await expect(palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({ palveluPalauteInput: { arvosana: 0 } })).to.be.rejectedWith(
      "arvosana"
    );
  });

  it("heittää virheen kun arvosana on 6", async () => {
    await expect(palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({ palveluPalauteInput: { arvosana: 6 } })).to.be.rejectedWith(
      "arvosana"
    );
  });

  it("heittää virheen kun tarkempi ylittää 2000 merkkiä", async () => {
    await expect(
      palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({
        palveluPalauteInput: { arvosana: 3, tarkempi: "a".repeat(2001) },
      })
    ).to.be.rejectedWith("tarkempi");
  });

  it("does not throw when sendEmail fails", async () => {
    sendEmailStub.rejects(new Error("SMTP error"));

    await expect(
      palautePalvelustaJulkinenHandler.lisaaPalautePalvelusta({
        palveluPalauteInput: { arvosana: 3 },
      })
    ).to.not.be.rejected;
  });
});
