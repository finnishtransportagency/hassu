import Button from "@components/button/Button";
import Section from "@components/layout/Section2";
import { Stack } from "@mui/system";
import React, { useState } from "react";
import PalautaDialog from "../Dialogs/PalautaDialog";
import HyvaksyDialog from "../Dialogs/HyvaksyDialog";
import LahetaAllekirjoittajalleDialog from "../Dialogs/LahetaAllekirjoittajalleDialog";
import { SahkopostiVastaanottaja } from "@services/api";

type TraficomProps = {
  variant: "traficom";
  invalidPoistumisPaiva: boolean;
  asianhallintaVaarassaTilassa: boolean;
  hyvaksymisEsitysTiedostojaPuuttuu: boolean;
};

type AllekirjoittajaProps = {
  variant: "allekirjoittaja";
  invalidPoistumisPaiva: boolean;
};

type Props = {
  versio: number;
  oid: string;
  vastaanottajat: SahkopostiVastaanottaja[];
  onHyvaksyntavuorossa: boolean;
} & (TraficomProps | AllekirjoittajaProps);

export default function HyvaksyTaiPalautaPainikkeet({ versio, oid, vastaanottajat, onHyvaksyntavuorossa, ...rest }: Props) {
  const [isOpenPalauta, setIsOpenPalauta] = useState(false);
  const [isOpenToiminto, setIsOpenToiminto] = useState(false);

  const disabled =
    !onHyvaksyntavuorossa ||
    (rest.variant === "traficom"
      ? rest.invalidPoistumisPaiva || rest.asianhallintaVaarassaTilassa || rest.hyvaksymisEsitysTiedostojaPuuttuu
      : rest.invalidPoistumisPaiva);

  return (
    <>
      <Section noDivider>
        <Stack direction={["column", "column", "row"]} justifyContent={[undefined, undefined, "flex-end"]}>
          <Button
            type="button"
            id={onHyvaksyntavuorossa ? "button_reject" : `button_reject_${rest.variant}`}
            disabled={!onHyvaksyntavuorossa}
            onClick={() => setIsOpenPalauta(true)}
          >
            Palauta tai muokkaa
          </Button>
          <Button
            type="button"
            id={onHyvaksyntavuorossa ? "button_open_acceptance_dialog" : `button_open_acceptance_dialog_${rest.variant}`}
            primary
            disabled={disabled}
            onClick={() => setIsOpenToiminto(true)}
          >
            {rest.variant === "allekirjoittaja" ? "Lähetä linkki allekirjoittajalle" : "Lähetä hyväksyttäväksi Traficomiin"}
          </Button>
        </Stack>
      </Section>
      <PalautaDialog open={isOpenPalauta} onClose={() => setIsOpenPalauta(false)} versio={versio} oid={oid} variant={rest.variant} />
      {rest.variant === "allekirjoittaja" ? (
        <LahetaAllekirjoittajalleDialog
          open={isOpenToiminto}
          onClose={() => setIsOpenToiminto(false)}
          versio={versio}
          oid={oid}
          vastaanottajat={vastaanottajat}
        />
      ) : (
        <HyvaksyDialog
          open={isOpenToiminto}
          onClose={() => setIsOpenToiminto(false)}
          versio={versio}
          oid={oid}
          vastaanottajat={vastaanottajat}
        />
      )}
    </>
  );
}
