// Contains code generated or recommended by Amazon Q
import Button from "@components/button/Button";
import IconButton from "@components/button/IconButton";
import { TextFieldWithController } from "@components/form/TextFieldWithController";
import { H3 } from "@components/Headings";
import { Stack, styled } from "@mui/system";
import { ReactElement, useCallback } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { useIsBelowBreakpoint } from "src/hooks/useIsSize";
import { EnnakkoneuvotteluForm, HyvaksymisEsitysForm } from "../hyvaksymisEsitysFormUtil";

export type VastaanottajatVariant = "ennakkoneuvottelu" | "allekirjoittaja" | "traficom";

interface Props {
  variant: VastaanottajatVariant;
}

const config: Record<VastaanottajatVariant, { heading: string; text: ReactElement; label: string }> = {
  ennakkoneuvottelu: {
    heading: "Aineistolinkin vastaanottajat",
    label: "Sähköpostiosoite *",
    text: (
      <p>
        Lisää lähetettävälle aineistolinkille vastaanottaja. Jos linkki pitää lähettää useammalle kuin yhdelle vastaanottajalle, lisää uusi
        rivi Lisää uusi -painikkeella.
      </p>
    ),
  },
  allekirjoittaja: {
    heading: "Hyväksymisesityksen aineistolinkin lähettäminen allekirjoittajalle",
    label: "Allekirjoittajan sähköpostiosoite *",
    text: (
      <p>
        Voit lähettää hyväksymisesityksen aineiston allekirjoittajalle (ratkaisija) tarkasteltavaksi linkkinä. Allekirjoittaja saa linkin
        sähköpostitse.{" "}
        <b>
          Linkki lähetetään ensin projektipäällikölle hyväksyttäväksi. Jos projektipäällikkö hyväksyy lähettämisen, linkki lähetetään
          allekirjoittajalle.
        </b>
      </p>
    ),
  },
  traficom: {
    heading: "Hyväksymisesityksen lähettäminen Traficomiin",
    label: "Sähköpostiosoite *",
    text: (
      <p>
        Lisää lähetettävälle hyväksymisesitykselle vastaanottaja Traficomissa. Jos hyväksymisesitys pitää lähettää useammalle kuin yhdelle
        vastaanottajalle, lisää uusi rivi &quot;Lisää uusi&quot; -painikkeella.{" "}
        <b>
          Kun painat Lähetä hyväksyttäväksi Traficomiin -painiketta, projektipäällikölle saa ensin tiedon lähetyspyynnöstä. Hyväksymisesitys
          lähetetään Traficomiin vasta projektipäällikön hyväksynnän jälkeen.
        </b>
      </p>
    ),
  },
};

export default function Vastaanottajat({ variant }: Readonly<Props>): ReactElement {
  const { control } = useFormContext<HyvaksymisEsitysForm & EnnakkoneuvotteluForm>();
  const isEnnakkoneuvottelu = variant === "ennakkoneuvottelu";
  const isAllekirjoittaja = variant === "allekirjoittaja";
  const fieldName = isEnnakkoneuvottelu
    ? "ennakkoNeuvottelu.vastaanottajat"
    : isAllekirjoittaja
    ? "muokattavaHyvaksymisEsitys.allekirjoittajaVastaanottajat"
    : "muokattavaHyvaksymisEsitys.vastaanottajat";
  const { fields, remove, append } = useFieldArray({
    name: fieldName,
    control,
  });

  const addNew = useCallback(() => append({ sahkoposti: "" }), [append]);

  const isMobile = useIsBelowBreakpoint("md");
  const { heading, text, label } = config[variant];

  return (
    <>
      <H3 variant="h2">{heading}</H3>
      {text}
      {fields.map((field, index) => (
        <Stack direction="row" key={field.id}>
          <TextFieldWithController
            label={label}
            sx={{ minWidth: { md: "335px" } }}
            fullWidth={isMobile}
            controllerProps={{
              control,
              name: `${fieldName}.${index}.sahkoposti`,
            }}
          />
          {!!index && (
            <IconButtonWrapper>
              <IconButton
                type="button"
                onClick={() => {
                  remove(index);
                }}
                icon="trash"
              />
            </IconButtonWrapper>
          )}
        </Stack>
      ))}
      <Button onClick={addNew} type="button" id="lisaa_uusi_vastaanottaja">
        Lisää uusi +
      </Button>
    </>
  );
}

const IconButtonWrapper = styled("div")({ display: "flex", alignItems: "end" });
