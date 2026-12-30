// Contains code generated or recommended by Amazon Q
import HassuDialog from "@components/HassuDialog";
import Button from "@components/button/Button";
import { DialogActions, DialogContent } from "@mui/material";
import React from "react";

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  vastaanottajat: { sahkoposti: string }[];
  onPaivitys: boolean;
};

export default function LahetaHyvaksyttavaksiDialog({ open, onClose, onConfirm, vastaanottajat, onPaivitys }: Props) {
  return (
    <HassuDialog
      title={onPaivitys ? "Lähetä aineistolinkin päivitys hyväksyttäväksi" : "Lähetä aineistolinkki hyväksymisesityksen allekirjoittajalle"}
      hideCloseButton
      open={open}
      onClose={onClose}
      maxWidth={"sm"}
    >
      <form style={{ display: "contents" }}>
        <DialogContent>
          <p>
            {onPaivitys
              ? "Olet lähettämässä hyväksymisesityksen aineistolinkin päivityksen allekirjoittajalle (ratkaisija)."
              : "Olet lähettämässä hyväksymisesityksen aineiston allekirjoittajalle (ratkaisija) tarkasteltavaksi linkkinä."}{" "}
            Allekirjoittaja saa linkin sähköpostitse osoitteeseen:
          </p>
          {vastaanottajat.length > 0 && (
            <>
              <ul className="vayla-dialog-list">
                {vastaanottajat.map(({ sahkoposti }) => (
                  <li key={sahkoposti}>{sahkoposti}</li>
                ))}
              </ul>
            </>
          )}
          <p>
            Pyyntö lähetetään ensin projektipäällikölle hyväksyttäväksi. Hän voi hyväksyä lähettämisen tai palauttaa esityksen
            muokattavaksi. Jos projektipäällikkö hyväksyy lähettämisen, linkki lähetetään allekirjoittajalle.
          </p>
        </DialogContent>
        <DialogActions>
          <Button id="laheta_hyvaksyttavaksi_confirm" primary type="button" onClick={onConfirm}>
            Lähetä hyväksyttäväksi
          </Button>
          <Button type="button" onClick={onClose}>
            Peruuta
          </Button>
        </DialogActions>
      </form>
    </HassuDialog>
  );
}
