import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useFormContext as mockUseFormContext } from "react-hook-form";
import { createTheme, ThemeProvider } from "@mui/material";
import { HyvaksymisEsityksenLahetyskohde, HyvaksymisEsityksenTiedot, HyvaksymisTila } from "@services/api";
import HyvaksymisEsitysLukutila from "@components/HyvaksymisEsitys/HyvaksymisEsitysLukutila";

const mockUseKayttoOikeudet = jest.fn();
const mockLataa = jest.fn();
const mockReload = jest.fn();
const mockSuccess = jest.fn();
const mockError = jest.fn();
const mockLahetaTallennettu = jest.fn();
const mockApi = {
  lataaAllekirjoitettuHyvaksymisEsitys: mockLataa,
  lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi: mockLahetaTallennettu,
};

jest.mock("src/hooks/useKayttoOikeudet", () => ({ __esModule: true, default: () => mockUseKayttoOikeudet() }));
jest.mock("src/hooks/useApi", () => ({ __esModule: true, default: () => mockApi }));
jest.mock("src/hooks/useHyvaksymisEsitys", () => ({ __esModule: true, default: () => ({ mutate: mockReload }) }));
jest.mock("src/hooks/useSpinnerAndSuccessMessage", () => ({ __esModule: true, default: () => jest.fn() }));
jest.mock("src/hooks/useLoadingSpinner", () => ({ __esModule: true, default: () => ({ withLoadingSpinner: (p: Promise<unknown>) => p }) }));
jest.mock("src/hooks/useSnackbars", () => ({
  __esModule: true,
  default: () => ({ showSuccessMessage: mockSuccess, showErrorMessage: mockError }),
}));
jest.mock("next-translate/useTranslation", () => ({ __esModule: true, default: () => ({ t: (key: string) => key }) }));
jest.mock("@components/projekti/ProjektiPageLayout", () => ({
  __esModule: true,
  default: ({ children, contentAsideTitle }: { children: React.ReactNode; contentAsideTitle: React.ReactNode }) => (
    <main>
      {contentAsideTitle}
      {children}
    </main>
  ),
}));
jest.mock("@components/HyvaksymisEsitys/LomakeComponents/HyvaksymisEsitysTiedosto", () => ({
  __esModule: true,
  default: () => {
    const { watch, setValue } = mockUseFormContext();
    const files = watch("muokattavaHyvaksymisEsitys.hyvaksymisEsitys");
    return (
      <div>
        Allekirjoitetun esityksen lataus
        <span>{files.map(({ nimi }: { nimi: string }) => nimi).join(", ")}</span>
        <button
          onClick={() =>
            setValue("muokattavaHyvaksymisEsitys.hyvaksymisEsitys", [...files, { uuid: "new", nimi: "uusi.pdf", tiedosto: "upload" }])
          }
        >
          Lisää tiedosto
        </button>
        <button onClick={() => setValue("muokattavaHyvaksymisEsitys.hyvaksymisEsitys", [])}>Poista tiedostot</button>
      </div>
    );
  },
}));
jest.mock("@components/HyvaksymisEsitys/LomakeComponents/AsianhallintaStatusNotification", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@components/HyvaksymisEsitys/Dialogs/PalautaDialog", () => ({
  __esModule: true,
  default: ({ open, variant }: { open: boolean; variant: string }) => (open ? <div>{variant} palautusdialogi</div> : null),
}));
jest.mock("@components/HyvaksymisEsitys/Dialogs/HyvaksyDialog", () => ({
  __esModule: true,
  default: ({ open }: { open: boolean }) => (open ? <div>Traficom-dialogi</div> : null),
}));
jest.mock("@components/HyvaksymisEsitys/Dialogs/LahetaAllekirjoittajalleDialog", () => ({
  __esModule: true,
  default: ({ open }: { open: boolean }) => (open ? <div>Allekirjoittajadialogi</div> : null),
}));
jest.mock("@components/HassuAccordion", () => ({ __esModule: true, default: () => null }));
jest.mock("@components/table/HassuTable", () => ({ __esModule: true, default: () => null }));

const tiedot: HyvaksymisEsityksenTiedot = {
  __typename: "HyvaksymisEsityksenTiedot",
  oid: "test-oid",
  versio: 1,
  aineistotValmiit: true,
  vaiheOnAktiivinen: true,
  muokkauksenVoiAvata: false,
  perustiedot: { __typename: "ProjektinPerustiedot", suunnitelmanNimi: "Testi" },
  tuodutTiedostot: { __typename: "HyvaksymisEsityksenTuodutTiedostot" },
  asianhallinta: { __typename: "AsianhallintaNew", aktivoitavissa: false, inaktiivinen: true },
  hyvaksymisEsitys: {
    __typename: "HyvaksymisEsitys",
    hash: "test-hash",
    tila: HyvaksymisTila.ODOTTAA_HYVAKSYNTAA,
    lahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
    poistumisPaiva: "2099-12-31",
  },
};

function renderLukutila(data: HyvaksymisEsityksenTiedot) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <HyvaksymisEsitysLukutila hyvaksymisEsityksenTiedot={data} />
    </ThemeProvider>
  );
}

describe("Lukutilan hyväksyntäpainikkeet", () => {
  beforeEach(() => {
    mockUseKayttoOikeudet.mockReturnValue({ data: { onProjektipaallikkoTaiVarahenkilo: true } });
  });

  it("kertoo allekirjoittajalinkin hyväksynnästä erillään Traficom-pyynnöstä", () => {
    renderLukutila({
      ...tiedot,
      julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        hyvaksymisPaiva: "2026-01-01",
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.TRAFICOM,
      },
    });
    expect(screen.getByText(/Aineistolinkin lähettäminen allekirjoittajalle on hyväksytty/)).toBeInTheDocument();
    expect(screen.queryByText(/Hyväksymisesitys on lähetetty vastaanottajalle/)).not.toBeInTheDocument();
  });

  it("säilyttää vanhan ilmoituksen Traficom-lähetykselle", () => {
    renderLukutila({
      ...tiedot,
      julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.TRAFICOM,
      hyvaksymisEsitys: { ...tiedot.hyvaksymisEsitys!, hyvaksymisPaiva: "2026-01-01" },
    });
    expect(screen.getByText(/Hyväksymisesitys on lähetetty vastaanottajalle/)).toBeInTheDocument();
    expect(screen.queryByText(/Aineistolinkin lähettäminen allekirjoittajalle on hyväksytty/)).not.toBeInTheDocument();
  });

  describe("Allekirjoitetun esityksen tiedostot lukutilassa", () => {
    const hyvaksytty = {
      ...tiedot,
      muokkauksenVoiAvata: true,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        tila: HyvaksymisTila.HYVAKSYTTY,
        lisatiedot: "Vain luku",
        hyvaksymisEsitys: [{ __typename: "LadattuTiedostoNew" as const, uuid: "old", nimi: "vanha.pdf" }],
      },
    };

    beforeEach(() => {
      jest.clearAllMocks();
      mockUseKayttoOikeudet.mockReturnValue({ data: { omaaMuokkausOikeuden: true } });
      mockLataa.mockResolvedValue("test-oid");
      mockReload.mockResolvedValue(undefined);
    });

    it("tallentaa lisätyn tiedoston ja jättää muut tiedot lukutilaan", async () => {
      renderLukutila(hyvaksytty);
      fireEvent.click(screen.getByRole("button", { name: "Lisää tiedosto" }));
      await waitFor(() => expect(mockLataa).toHaveBeenCalledTimes(1));
      expect(mockLataa).toHaveBeenCalledWith({
        oid: "test-oid",
        versio: 1,
        hyvaksymisEsitys: [
          { uuid: "old", nimi: "vanha.pdf", tiedosto: undefined },
          { uuid: "new", nimi: "uusi.pdf", tiedosto: "upload" },
        ],
      });
      await waitFor(() => expect(mockReload).toHaveBeenCalledTimes(1));
      expect(screen.getByText("Vain luku")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Muokkaa" })).toBeInTheDocument();
    });

    it("tallentaa myös tiedoston poistamisen", async () => {
      renderLukutila(hyvaksytty);
      fireEvent.click(screen.getByRole("button", { name: "Poista tiedostot" }));
      await waitFor(() => expect(mockLataa).toHaveBeenCalledWith({ oid: "test-oid", versio: 1, hyvaksymisEsitys: [] }));
    });

    it("käyttää seuraavassa muutoksessa päivitettyä versiota ja tiedostolistaa", async () => {
      const { rerender } = renderLukutila(hyvaksytty);
      fireEvent.click(screen.getByRole("button", { name: "Lisää tiedosto" }));
      await waitFor(() => expect(mockReload).toHaveBeenCalledTimes(1));
      rerender(
        <ThemeProvider theme={createTheme()}>
          <HyvaksymisEsitysLukutila
            hyvaksymisEsityksenTiedot={{
              ...hyvaksytty,
              versio: 2,
              hyvaksymisEsitys: {
                ...hyvaksytty.hyvaksymisEsitys,
                hyvaksymisEsitys: [
                  ...hyvaksytty.hyvaksymisEsitys.hyvaksymisEsitys,
                  { __typename: "LadattuTiedostoNew", uuid: "new", nimi: "uusi.pdf" },
                ],
              },
            }}
          />
        </ThemeProvider>
      );
      expect(screen.getByText("vanha.pdf, uusi.pdf")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Poista tiedostot" }));
      await waitFor(() => expect(mockLataa).toHaveBeenLastCalledWith({ oid: "test-oid", versio: 2, hyvaksymisEsitys: [] }));
      expect(mockLataa).toHaveBeenCalledTimes(2);
    });

    it("palauttaa tiedostolistan ja ilmoittaa epäonnistumisesta", async () => {
      mockLataa.mockRejectedValue(new Error("test"));
      renderLukutila(hyvaksytty);
      fireEvent.click(screen.getByRole("button", { name: "Poista tiedostot" }));
      await waitFor(() => expect(mockError).toHaveBeenCalled());
      expect(screen.getByText("vanha.pdf")).toBeInTheDocument();
      expect(mockLataa).toHaveBeenCalledTimes(1);
    });

    it("ei näytä tiedostojen muokkausta ilman muokkausoikeutta", () => {
      mockUseKayttoOikeudet.mockReturnValue({ data: { omaaMuokkausOikeuden: false } });
      renderLukutila(hyvaksytty);
      expect(screen.queryByText("Allekirjoitetun esityksen lataus")).not.toBeInTheDocument();
    });
  });

  it("näyttää molemmat painikeparit ja sallii vain odottavan allekirjoittajapyynnön käsittelyn", () => {
    renderLukutila(tiedot);
    const allekirjoittaja = screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" });
    const traficom = screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" });
    const palautukset = screen.getAllByRole("button", { name: "Palauta tai muokkaa" });
    expect(allekirjoittaja).toBeEnabled();
    expect(traficom).toBeDisabled();
    expect(palautukset[0]).toBeEnabled();
    expect(palautukset[1]).toBeDisabled();
    expect(allekirjoittaja.id).not.toEqual(traficom.id);
    fireEvent.click(traficom);
    expect(screen.queryByText("Traficom-dialogi")).not.toBeInTheDocument();
    fireEvent.click(allekirjoittaja);
    expect(screen.getByText("Allekirjoittajadialogi")).toBeInTheDocument();
    fireEvent.click(palautukset[0]);
    expect(screen.getByText("allekirjoittaja palautusdialogi")).toBeInTheDocument();
  });

  it("sallii Traficom-pyynnön käsittelyn, mutta ei allekirjoittajapyynnön käsittelyä", () => {
    renderLukutila({
      ...tiedot,
      julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        hyvaksymisEsitys: [
          { __typename: "LadattuTiedostoNew", uuid: "1", nimi: "allekirjoitettu.pdf" },
          { __typename: "LadattuTiedostoNew", uuid: "2", nimi: "liite.pdf" },
        ],
      },
    });
    expect(screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeEnabled();
    const palautukset = screen.getAllByRole("button", { name: "Palauta tai muokkaa" });
    expect(palautukset[0]).toBeDisabled();
    expect(palautukset[1]).toBeEnabled();
    fireEvent.click(palautukset[1]);
    expect(screen.getByText("traficom palautusdialogi")).toBeInTheDocument();
  });

  it("pitää vanhan kohteettoman hyväksyntäpyynnön Traficom-pyyntönä", () => {
    renderLukutila({
      ...tiedot,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        lahetyskohde: null,
        hyvaksymisEsitys: [
          { __typename: "LadattuTiedostoNew", uuid: "1", nimi: "allekirjoitettu.pdf" },
          { __typename: "LadattuTiedostoNew", uuid: "2", nimi: "liite.pdf" },
        ],
      },
    });
    expect(screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeEnabled();
  });

  it("estää Traficom-hyväksynnän alle kahdella tiedostolla, mutta sallii palautuksen korjattavaksi", () => {
    const vajaatTiedostot = [{ __typename: "LadattuTiedostoNew" as const, uuid: "1", nimi: "allekirjoitettu.pdf" }];
    const props = (tiedostot: typeof vajaatTiedostot) => ({
      ...tiedot,
      julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        lahetyskohde: HyvaksymisEsityksenLahetyskohde.TRAFICOM,
        hyvaksymisEsitys: tiedostot,
      },
    });
    const { rerender } = renderLukutila(props([]));
    const traficom = screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" });
    expect(traficom).toBeDisabled();
    expect(screen.getByText("Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Palauta tai muokkaa" })[1]).toBeEnabled();
    rerender(
      <ThemeProvider theme={createTheme()}>
        <HyvaksymisEsitysLukutila hyvaksymisEsityksenTiedot={props(vajaatTiedostot)} />
      </ThemeProvider>
    );
    expect(traficom).toBeDisabled();
  });

  it("näyttää molemmat painikeparit pois käytöstä, kun allekirjoittajapyyntö on jo hyväksytty", () => {
    renderLukutila({
      ...tiedot,
      hyvaksymisEsitys: { ...tiedot.hyvaksymisEsitys!, tila: HyvaksymisTila.HYVAKSYTTY },
    });
    expect(screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeDisabled();
    screen.getAllByRole("button", { name: "Palauta tai muokkaa" }).forEach((button) => expect(button).toBeDisabled());
  });

  describe("Tallennetun esityksen lähettäminen hyväksyttäväksi", () => {
    const tiedostot = [
      { __typename: "LadattuTiedostoNew" as const, uuid: "1", nimi: "esitys.pdf" },
      { __typename: "LadattuTiedostoNew" as const, uuid: "2", nimi: "liite.pdf" },
    ];
    const valmis = {
      ...tiedot,
      julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      hyvaksymisEsitys: {
        ...tiedot.hyvaksymisEsitys!,
        tila: HyvaksymisTila.HYVAKSYTTY,
        hyvaksymisEsitys: tiedostot,
        vastaanottajat: [{ __typename: "SahkopostiVastaanottaja" as const, sahkoposti: "vastaanottaja@example.fi" }],
        laskutustiedot: {
          __typename: "Laskutustiedot" as const,
          ovtTunnus: "ovt",
          verkkolaskuoperaattorinTunnus: "operaattori",
          viitetieto: "viite",
        },
      },
    };

    beforeEach(() => {
      jest.clearAllMocks();
      mockUseKayttoOikeudet.mockReturnValue({ data: { omaaMuokkausOikeuden: true } });
      mockLahetaTallennettu.mockResolvedValue("test-oid");
      mockReload.mockResolvedValue(undefined);
    });

    it("aktivoi pyynnön vasta kahdella tallennetulla tiedostolla", () => {
      const { rerender } = renderLukutila({ ...valmis, hyvaksymisEsitys: { ...valmis.hyvaksymisEsitys, hyvaksymisEsitys: [] } });
      const button = screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" });
      expect(button).toBeDisabled();
      rerender(
        <ThemeProvider theme={createTheme()}>
          <HyvaksymisEsitysLukutila
            hyvaksymisEsityksenTiedot={{
              ...valmis,
              hyvaksymisEsitys: { ...valmis.hyvaksymisEsitys, hyvaksymisEsitys: tiedostot.slice(0, 1) },
            }}
          />
        </ThemeProvider>
      );
      expect(button).toBeDisabled();
      rerender(
        <ThemeProvider theme={createTheme()}>
          <HyvaksymisEsitysLukutila hyvaksymisEsityksenTiedot={valmis} />
        </ThemeProvider>
      );
      expect(button).toBeEnabled();
    });

    it("lähettää vain tallennetun esityksen hyväksyttäväksi", async () => {
      renderLukutila(valmis);
      fireEvent.click(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" }));
      await waitFor(() => expect(mockLahetaTallennettu).toHaveBeenCalledWith({ oid: "test-oid", versio: 1 }));
      await waitFor(() => expect(mockSuccess).toHaveBeenCalled());
      expect(mockReload).toHaveBeenCalled();
    });

    for (const kentta of ["vastaanottajat", "laskutustiedot"] as const) {
      it(`ohjaa täydentämään puuttuvat ${kentta}`, () => {
        renderLukutila({ ...valmis, hyvaksymisEsitys: { ...valmis.hyvaksymisEsitys, [kentta]: null } });
        fireEvent.click(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" }));
        expect(mockLahetaTallennettu).not.toHaveBeenCalled();
        expect(mockError).toHaveBeenCalledWith(expect.stringContaining("muokkaustilassa"));
      });
    }

    it("ei salli lähettämistä ilman muokkausoikeutta", () => {
      mockUseKayttoOikeudet.mockReturnValue({ data: { omaaMuokkausOikeuden: false } });
      renderLukutila(valmis);
      expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeDisabled();
    });

    it("ilmoittaa lähetyksen epäonnistumisesta", async () => {
      mockLahetaTallennettu.mockRejectedValue(new Error("test"));
      renderLukutila(valmis);
      fireEvent.click(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" }));
      await waitFor(() => expect(mockError).toHaveBeenCalledWith(expect.stringContaining("Lähettämisen tilaa ei voitu varmistaa")));
      expect(mockSuccess).not.toHaveBeenCalled();
    });
  });

  it("näyttää painikkeet pois käytöstä käyttäjälle, jolla ei ole hyväksymisoikeutta", () => {
    mockUseKayttoOikeudet.mockReturnValue({ data: { onProjektipaallikkoTaiVarahenkilo: false } });
    renderLukutila(tiedot);
    expect(screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeDisabled();
    screen.getAllByRole("button", { name: "Palauta tai muokkaa" }).forEach((button) => expect(button).toBeDisabled());
  });
});
