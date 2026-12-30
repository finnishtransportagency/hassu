import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material";
import LahetaAllekirjoittajalleDialog from "@components/HyvaksymisEsitys/Dialogs/LahetaAllekirjoittajalleDialog";
import PalautaDialog from "@components/HyvaksymisEsitys/Dialogs/PalautaDialog";
import log from "loglevel";

const mockLaheta = jest.fn();
const mockPalauta = jest.fn();
const mockReload = jest.fn();
const mockPush = jest.fn();
const mockSuccess = jest.fn();

jest.mock("src/hooks/useApi", () => ({
  __esModule: true,
  default: () => ({ lahetaHyvaksymisEsitysAllekirjoittajalle: mockLaheta, palautaHyvaksymisEsitys: mockPalauta }),
}));
jest.mock("src/hooks/useHyvaksymisEsitys", () => ({ __esModule: true, default: () => ({ mutate: mockReload }) }));
jest.mock("src/hooks/useLoadingSpinner", () => ({
  __esModule: true,
  default: () => ({ withLoadingSpinner: (promise: Promise<unknown>) => promise }),
}));
jest.mock("src/hooks/useSnackbars", () => ({ __esModule: true, default: () => ({ showSuccessMessage: mockSuccess }) }));
jest.mock("next/router", () => ({ useRouter: () => ({ push: mockPush }) }));

function renderDialog(dialog: React.ReactElement) {
  return render(<ThemeProvider theme={createTheme()}>{dialog}</ThemeProvider>);
}

describe("Hyväksymisesityksen dialogit", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLaheta.mockResolvedValue("test-oid");
    mockPalauta.mockResolvedValue("test-oid");
    mockReload.mockResolvedValue(undefined);
    mockPush.mockResolvedValue(true);
  });

  it("näyttää allekirjoittajalinkin hyväksynnän vastaanottajat ja lähettää linkin vahvistettaessa", async () => {
    const onClose = jest.fn();
    renderDialog(
      <LahetaAllekirjoittajalleDialog
        open
        onClose={onClose}
        oid="test-oid"
        versio={3}
        vastaanottajat={[
          { __typename: "SahkopostiVastaanottaja", sahkoposti: "yksi@example.com" },
          { __typename: "SahkopostiVastaanottaja", sahkoposti: "kaksi@example.com" },
        ]}
      />
    );

    expect(screen.getByText("Lähetä linkki hyväksymisesityksen aineistoon allekirjoittajalle")).toBeInTheDocument();
    expect(screen.getByText("yksi@example.com")).toBeInTheDocument();
    expect(screen.getByText("kaksi@example.com")).toBeInTheDocument();
    expect(screen.getByText(/vahvistat hyväksymisesityksen linkin lähettämisen vastaanottajille/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hyväksy ja lähetä" }));

    await waitFor(() => expect(mockLaheta).toHaveBeenCalledWith({ oid: "test-oid", versio: 3 }));
    await waitFor(() => expect(mockReload).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ei sulje hyväksyntädialogia tai näytä onnistumista lähetyksen epäonnistuessa", async () => {
    const onClose = jest.fn();
    const logError = jest.spyOn(log, "error").mockImplementation(() => undefined);
    mockLaheta.mockRejectedValue(new Error("Lähetys epäonnistui"));
    renderDialog(<LahetaAllekirjoittajalleDialog open onClose={onClose} oid="test-oid" versio={3} vastaanottajat={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Hyväksy ja lähetä" }));

    await waitFor(() => expect(logError).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(mockReload).not.toHaveBeenCalled();
    expect(mockSuccess).not.toHaveBeenCalled();
    logError.mockRestore();
  });

  it("palauttaa allekirjoittajan lähetyspyynnön muokattavaksi vain annetulla syyllä", async () => {
    const onClose = jest.fn();
    renderDialog(<PalautaDialog open onClose={onClose} oid="test-oid" versio={4} variant="allekirjoittaja" />);

    expect(screen.getByText("Palauta hyväksymisesityksen aineistolinkin lähetyspyyntö allekirjoittajalle")).toBeInTheDocument();
    expect(screen.getByText(/Olet palauttamassa hyväksymisesityksen aineistolinkin lähetyspyynnön korjattavaksi/)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveAttribute("maxlength", "200");
    fireEvent.click(screen.getByRole("button", { name: "Siirry muokkaamaan" }));
    expect(await screen.findByText("Palautuksen syy täytyy antaa")).toBeInTheDocument();
    expect(mockPalauta).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Täydennä aineistoa" } });
    fireEvent.click(screen.getByRole("button", { name: "Siirry muokkaamaan" }));
    await waitFor(() => expect(mockPalauta).toHaveBeenCalledWith({ oid: "test-oid", versio: 4, syy: "Täydennä aineistoa" }));
    await waitFor(() => expect(mockReload).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockSuccess).toHaveBeenCalledWith("Hyväksymisesityksen palautus onnistui");
  });

  it("näyttää Traficom-palautuksen tekstit ja palauttaa esityksen ennen poistumista", async () => {
    const onClose = jest.fn();
    renderDialog(<PalautaDialog open onClose={onClose} oid="test-oid" versio={5} variant="traficom" />);

    expect(screen.getByText("Palauta hyväksymisesityksen lähettäminen Traficomiin")).toBeInTheDocument();
    expect(screen.getByText(/Olet palauttamassa hyväksymisesityksen Traficom-lähetyspyynnön korjattavaksi/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Palauta ja siirry muokkaamaan" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Korjaa liitteet" } });
    fireEvent.click(screen.getByRole("button", { name: "Palauta ja poistu" }));

    await waitFor(() => expect(mockPalauta).toHaveBeenCalledWith({ oid: "test-oid", versio: 5, syy: "Korjaa liitteet" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/yllapito/projekti/test-oid"), { timeout: 3000 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  it("sulkee palautusdialogin peruuttamalla ilman palautusta", () => {
    const onClose = jest.fn();
    renderDialog(<PalautaDialog open onClose={onClose} oid="test-oid" versio={4} variant="allekirjoittaja" />);
    fireEvent.click(screen.getByRole("button", { name: "Peruuta" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPalauta).not.toHaveBeenCalled();
  });
});
