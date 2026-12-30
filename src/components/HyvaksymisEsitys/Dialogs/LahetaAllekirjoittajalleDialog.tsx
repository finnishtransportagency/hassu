// Contains code generated or recommended by Amazon Q
import HassuDialog from "@components/HassuDialog";
import Button from "@components/button/Button";
import { DialogActions, DialogContent } from "@mui/material";
import React from "react";
import useApi from "src/hooks/useApi";
import useHyvaksymisEsitys from "src/hooks/useHyvaksymisEsitys";
import useSpinnerAndSuccessMessage from "src/hooks/useSpinnerAndSuccessMessage";
import { SahkopostiVastaanottaja } from "@services/api";

type Props = {
  open: boolean;
  onClose: () => void;
  oid: string;
  versio: number;
  vastaanottajat: SahkopostiVastaanottaja[];
};

export default function LahetaAllekirjoittajalleDialog({ open, onClose, oid, versio, vastaanottajat }: Props) {
  const api = useApi();
  const { mutate: reloadData } = useHyvaksymisEsitys();

  const laheta = useSpinnerAndSuccessMessage(async () => {
    await api.lahetaHyvaksymisEsitysAllekirjoittajalle({ oid, versio });
    onClose();
    await reloadData();
  }, "Aineistolinkki lähetetty allekirjoittajalle");

  return (
    <HassuDialog
      title="Lähetä linkki hyväksymisesityksen aineistoon allekirjoittajalle"
      hideCloseButton
      open={open}
      onClose={onClose}
      maxWidth="sm"
    >
      <form style={{ display: "contents" }}>
        <DialogContent>
          <p>Olet lähettämässä linkin hyväksymisesityksen aineistoon sähköpostilla seuraaville tahoille:</p>
          <ul className="vayla-dialog-list">
            {vastaanottajat?.map(({ sahkoposti }) => (
              <li key={sahkoposti}>{sahkoposti}</li>
            ))}
          </ul>
          <p>Klikkaamalla Hyväksy ja lähetä -painiketta vahvistat hyväksymisesityksen linkin lähettämisen vastaanottajille.</p>
        </DialogContent>
        <DialogActions>
          <Button id="laheta_allekirjoittajalle_confirm" primary type="button" onClick={laheta}>
            Hyväksy ja lähetä
          </Button>
          <Button type="button" onClick={onClose}>
            Peruuta
          </Button>
        </DialogActions>
      </form>
    </HassuDialog>
  );
}
