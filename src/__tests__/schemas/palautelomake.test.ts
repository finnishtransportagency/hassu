// Contains code generated or recommended by Amazon Q
import { palautelomakeSchema } from "../../components/kansalainen/tietoaPalvelusta/AnnaPalvelustaPalautettaDialog";

describe("palautelomakeSchema", () => {
  it("hyväksyy validin lomakkeen", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 3 })).resolves.toBeDefined();
  });

  it("hylkää kun arvosana puuttuu", async () => {
    await expect(palautelomakeSchema.validate({})).rejects.toThrow();
  });

  it("hylkää arvosanan 0", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 0 })).rejects.toThrow();
  });

  it("hylkää arvosanan yli 5", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 6 })).rejects.toThrow();
  });

  it("hyväksyy tarkempi-kentän alle 2000 merkkiä", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 3, tarkempi: "a".repeat(2000) })).resolves.toBeDefined();
  });

  it("hylkää tarkempi-kentän yli 2000 merkkiä", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 3, tarkempi: "a".repeat(2001) })).rejects.toThrow();
  });

  it("hyväksyy osaAlueet-listan", async () => {
    await expect(palautelomakeSchema.validate({ arvosana: 3, osaAlueet: ["helppokayttoisyys", "muu"] })).resolves.toBeDefined();
  });
});
