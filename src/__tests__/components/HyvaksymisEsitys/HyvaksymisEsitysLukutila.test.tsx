import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material";
import { HyvaksymisEsityksenLahetyskohde, HyvaksymisEsityksenTiedot, HyvaksymisTila } from "@services/api";
import HyvaksymisEsitysLukutila from "@components/HyvaksymisEsitys/HyvaksymisEsitysLukutila";

const mockUseKayttoOikeudet = jest.fn();

jest.mock("src/hooks/useKayttoOikeudet", () => ({ __esModule: true, default: () => mockUseKayttoOikeudet() }));
jest.mock("src/hooks/useApi", () => ({ __esModule: true, default: () => ({}) }));
jest.mock("src/hooks/useHyvaksymisEsitys", () => ({ __esModule: true, default: () => ({ mutate: jest.fn() }) }));
jest.mock("src/hooks/useSpinnerAndSuccessMessage", () => ({ __esModule: true, default: () => jest.fn() }));
jest.mock("src/hooks/useLoadingSpinner", () => ({ __esModule: true, default: () => ({ withLoadingSpinner: (p: Promise<unknown>) => p }) }));
jest.mock("src/hooks/useSnackbars", () => ({
  __esModule: true,
  default: () => ({ showSuccessMessage: jest.fn(), showErrorMessage: jest.fn() }),
}));
jest.mock("next-translate/useTranslation", () => ({ __esModule: true, default: () => ({ t: (key: string) => key }) }));
jest.mock("@components/projekti/ProjektiPageLayout", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
jest.mock("@components/HyvaksymisEsitys/hyvaksymisEsitysFormUtil", () => ({
  getDefaultValuesForForm: () => ({ muokattavaHyvaksymisEsitys: { hyvaksymisEsitys: [] } }),
}));
jest.mock("@components/HyvaksymisEsitys/LomakeComponents/HyvaksymisEsitysTiedosto", () => ({
  __esModule: true,
  default: () => <div>Allekirjoitetun esityksen lataus</div>,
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

  it("näyttää painikkeet pois käytöstä käyttäjälle, jolla ei ole hyväksymisoikeutta", () => {
    mockUseKayttoOikeudet.mockReturnValue({ data: { onProjektipaallikkoTaiVarahenkilo: false } });
    renderLukutila(tiedot);
    expect(screen.getByRole("button", { name: "Lähetä linkki allekirjoittajalle" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi Traficomiin" })).toBeDisabled();
    screen.getAllByRole("button", { name: "Palauta tai muokkaa" }).forEach((button) => expect(button).toBeDisabled());
  });
});
