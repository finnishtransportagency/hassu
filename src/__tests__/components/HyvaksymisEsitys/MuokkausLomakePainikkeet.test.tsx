import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HyvaksymisEsityksenLahetyskohde, HyvaksymisEsityksenTiedot } from "@services/api";
import { getAineistoKategoriat } from "common/aineistoKategoriat";
import MuokkausLomakePainikkeet from "@components/HyvaksymisEsitys/LomakeComponents/MuokkausLomakePainikkeet";
import { createTheme, ThemeProvider } from "@mui/material";

const mockSend = jest.fn().mockResolvedValue("test-oid");
const mockShowSuccess = jest.fn();
const mockReload = jest.fn();
const mockSulje = jest.fn().mockResolvedValue("test-oid");
let mockTiedostot: { uuid: string; nimi: string }[] = [];

jest.mock("react-hook-form", () => ({
  ...jest.requireActual("react-hook-form"),
  useFormContext: () => ({
    formState: { isDirty: false, isSubmitting: false },
    watch: (name: string) => {
      if (name.endsWith("suunnitelma") || name.endsWith("linkitetynProjektinAineisto")) return {};
      if (name.endsWith("allekirjoittajaVastaanottajat")) return [{ sahkoposti: "allekirjoittaja@example.com" }];
      if (name === "muokattavaHyvaksymisEsitys.hyvaksymisEsitys") return mockTiedostot;
      return [];
    },
  }),
}));
jest.mock("src/hooks/useHandleSubmit", () => ({
  useHandleSubmitContext: () => ({
    handleSubmit: (callback: (data: object) => void) => () => callback({}),
    handleDraftSubmit: (callback: (data: object) => void) => () => callback({}),
  }),
}));
jest.mock("src/hooks/useApi", () => ({
  __esModule: true,
  default: () => ({ tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle: mockSend, suljeHyvaksymisEsityksenMuokkaus: mockSulje }),
}));
jest.mock("src/hooks/useSnackbars", () => ({
  __esModule: true,
  default: () => ({ showSuccessMessage: mockShowSuccess }),
}));
jest.mock("src/hooks/useHyvaksymisEsitys", () => ({
  __esModule: true,
  default: () => ({ mutate: mockReload }),
}));
jest.mock("src/hooks/useLoadingSpinner", () => ({
  __esModule: true,
  default: () => ({ withLoadingSpinner: (promise: Promise<unknown>) => promise }),
}));
jest.mock("src/hooks/useLeaveConfirm", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("src/hooks/useCheckAineistoValmiit", () => ({ useCheckAineistoValmiit: () => jest.fn() }));
jest.mock("@components/HyvaksymisEsitys/hyvaksymisEsitysFormUtil", () => ({
  transformHyvaksymisEsitysFormToTallennaHyvaksymisEsitysInput: () => ({
    oid: "test-oid",
    versio: 1,
    muokattavaHyvaksymisEsitys: {},
  }),
}));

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
};

describe("Hyväksymisesityksen lähetyspyynnöt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTiedostot = [];
  });

  it("kertoo muokkauksen sulkemisen vaikutuksista ja pyytää vahvistuksen", async () => {
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <MuokkausLomakePainikkeet
          hyvaksymisesitys={{
            ...tiedot,
            julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
            hyvaksymisEsitys: { __typename: "HyvaksymisEsitys", hash: "test-hash", hyvaksymisPaiva: "2026-01-01" },
          }}
          aineistoKategoriat={getAineistoKategoriat({ projektiTyyppi: undefined })}
          submitVariant={{ current: undefined }}
        />
      </ThemeProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Sulje muokkaus" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Hyväksymisesityksen tiedostot palautetaan muokkauksen aloitushetkeen"));
    expect(mockSulje).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Sulje muokkaus" }));
    await waitFor(() => expect(mockSulje).toHaveBeenCalledWith({ oid: "test-oid", versio: 1 }));
    confirm.mockRestore();
  });

  describe("Traficom-lähetyspyyntö", () => {
    it("säilyttää alkuperäisen toiminnan, kun allekirjoittajapolkua ei ole käytetty", () => {
      render(
        <ThemeProvider theme={createTheme()}>
          <MuokkausLomakePainikkeet
            hyvaksymisesitys={tiedot}
            aineistoKategoriat={getAineistoKategoriat({ projektiTyyppi: undefined })}
            variant="traficom"
            submitVariant={{ current: undefined }}
          />
        </ThemeProvider>
      );
      expect(screen.getByRole("button", { name: "Lähetä Hyväksyttäväksi Traficomiin" })).toBeEnabled();
    });

    it("aktivoituu, kun hyväksymisesitykseen on ladattu vähintään kaksi tiedostoa", () => {
      mockTiedostot = [];
      const component = () => (
        <ThemeProvider theme={createTheme()}>
          <MuokkausLomakePainikkeet
            hyvaksymisesitys={{ ...tiedot, julkaistunLahetyskohde: HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA }}
            aineistoKategoriat={getAineistoKategoriat({ projektiTyyppi: undefined })}
            variant="traficom"
            submitVariant={{ current: undefined }}
          />
        </ThemeProvider>
      );
      const { rerender } = render(component());
      const button = screen.getByRole("button", { name: "Lähetä Hyväksyttäväksi Traficomiin" });
      expect(button).toBeDisabled();
      expect(screen.getByText("Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa.")).toBeInTheDocument();

      mockTiedostot = [{ uuid: "1", nimi: "ensimmainen.pdf" }];
      rerender(component());
      expect(button).toBeDisabled();

      mockTiedostot = [...mockTiedostot, { uuid: "2", nimi: "toinen.pdf" }];
      rerender(component());
      expect(button).toBeEnabled();
      expect(screen.queryByText("Lisää vähintään kaksi allekirjoitetun hyväksymisesityksen tiedostoa.")).not.toBeInTheDocument();
    });
  });

  const cases = [
    [undefined, "Lähetä linkki allekirjoittajalle", "Aineistolinkin lähetyspyyntö lähetettiin projektipäällikölle hyväksyttäväksi."],
    [
      HyvaksymisEsityksenLahetyskohde.TRAFICOM,
      "Lähetä linkki allekirjoittajalle",
      "Aineistolinkin lähetyspyyntö lähetettiin projektipäällikölle hyväksyttäväksi.",
    ],
    [
      HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA,
      "Lähetä päivitys hyväksyttäväksi",
      "Aineistolinkin päivityspyyntö lähetettiin projektipäällikölle hyväksyttäväksi.",
    ],
  ] as const;
  cases.forEach(([kohde, painike, ilmoitus]) => {
    it(`näyttää oikean pyynnön ja ilmoituksen, kun viimeisin kohde on ${kohde}`, async () => {
      const submitVariant: React.MutableRefObject<"allekirjoittaja" | "traficom" | undefined> = { current: undefined };
      render(
        <ThemeProvider theme={createTheme()}>
          <MuokkausLomakePainikkeet
            hyvaksymisesitys={{ ...tiedot, julkaistunLahetyskohde: kohde }}
            aineistoKategoriat={getAineistoKategoriat({ projektiTyyppi: undefined })}
            variant="allekirjoittaja"
            submitVariant={submitVariant}
          />
        </ThemeProvider>
      );

      fireEvent.click(screen.getByRole("button", { name: painike }));
      expect(screen.getByText(/Pyyntö lähetetään ensin projektipäällikölle hyväksyttäväksi/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Lähetä hyväksyttäväksi" }));

      await waitFor(() => expect(mockShowSuccess).toHaveBeenCalledWith(ilmoitus));
      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(submitVariant.current).toBe("allekirjoittaja");
    });
  });
});
