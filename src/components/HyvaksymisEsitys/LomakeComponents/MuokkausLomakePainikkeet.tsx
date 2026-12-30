// Contains code generated or recommended by Amazon Q
import Button from "@components/button/Button";
import Section from "@components/layout/Section2";
import { Stack } from "@mui/system";
import { SubmitHandler, useFormContext } from "react-hook-form";
import { TallennaHyvaksymisEsitysInput, HyvaksymisEsityksenTiedot, HyvaksymisEsityksenLahetyskohde, AineistoInputNew } from "@services/api";
import React, { useCallback, useState } from "react";
import { useHandleSubmitContext } from "src/hooks/useHandleSubmit";
import useSnackbars from "src/hooks/useSnackbars";
import log from "loglevel";
import useLoadingSpinner from "src/hooks/useLoadingSpinner";
import useApi from "src/hooks/useApi";
import useHyvaksymisEsitys from "src/hooks/useHyvaksymisEsitys";
import useLeaveConfirm from "src/hooks/useLeaveConfirm";
import { HyvaksymisEsitysForm, transformHyvaksymisEsitysFormToTallennaHyvaksymisEsitysInput } from "../hyvaksymisEsitysFormUtil";
import { AineistoKategoriat, kategorisoimattomatId } from "common/aineistoKategoriat";
import { FormAineistoNew } from "@components/projekti/common/Aineistot/util";
import { useCheckAineistoValmiit } from "src/hooks/useCheckAineistoValmiit";
import LahetaHyvaksyttavaksiDialog from "../Dialogs/LahetaHyvaksyttavaksiDialog";
import { HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN, HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT } from "common/schema/hyvaksymisEsitysSchema";

type Props = {
  hyvaksymisesitys: HyvaksymisEsityksenTiedot;
  aineistoKategoriat: AineistoKategoriat;
  variant?: "allekirjoittaja" | "traficom";
  submitVariant: React.MutableRefObject<"allekirjoittaja" | "traficom" | undefined>;
};

const adaptFormDataForAPI: (formData: HyvaksymisEsitysForm) => TallennaHyvaksymisEsitysInput = (data) => {
  return transformHyvaksymisEsitysFormToTallennaHyvaksymisEsitysInput(data);
};

export default function MuokkausLomakePainikkeet({ hyvaksymisesitys, aineistoKategoriat, variant, submitVariant }: Readonly<Props>) {
  const { showSuccessMessage } = useSnackbars();
  const onAllekirjoittajanPaivitys = hyvaksymisesitys.julkaistunLahetyskohde === HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const {
    formState: { isDirty, isSubmitting },
    watch,
  } = useFormContext<HyvaksymisEsitysForm>();

  const suunnitelma = watch("muokattavaHyvaksymisEsitys.suunnitelma");
  const muuAineistoVelhosta = watch("muokattavaHyvaksymisEsitys.muuAineistoVelhosta");
  const linkitetynProjektinAineisto = watch("muokattavaHyvaksymisEsitys.linkitetynProjektinAineisto");
  const hyvaksymisEsitysTiedostot = watch("muokattavaHyvaksymisEsitys.hyvaksymisEsitys");
  const hyvaksymisEsitysTiedostojaPuuttuu =
    onAllekirjoittajanPaivitys && (hyvaksymisEsitysTiedostot?.length ?? 0) < HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN;

  const { mutate: reloadProjekti } = useHyvaksymisEsitys();

  const { withLoadingSpinner } = useLoadingSpinner();
  const { handleDraftSubmit, handleSubmit } = useHandleSubmitContext<HyvaksymisEsitysForm>();
  const checkAineistoValmiit = useCheckAineistoValmiit(hyvaksymisesitys.oid);

  const api = useApi();

  const saveDraft: SubmitHandler<HyvaksymisEsitysForm> = useCallback(
    (formData) =>
      withLoadingSpinner(
        (async () => {
          try {
            const convertedFormData = adaptFormDataForAPI(formData);
            await api.tallennaHyvaksymisEsitys(convertedFormData);
            await checkAineistoValmiit({ retries: 5 });
            await reloadProjekti();
            showSuccessMessage("Tallennus onnistui");
          } catch (e) {
            log.error("OnSubmit Error", e);
          }
        })()
      ),
    [api, checkAineistoValmiit, reloadProjekti, showSuccessMessage, withLoadingSpinner]
  );

  useLeaveConfirm(!isSubmitting && isDirty);

  const suljeMuokkaus = useCallback(
    () =>
      withLoadingSpinner(
        (async () => {
          const vahvistettu = onAllekirjoittajanPaivitys
            ? window.confirm(
                "Muokkauksen sulkeminen palauttaa muut tiedot allekirjoittajalle lähetettyyn versioon. Myös muokkauksessa tallennetut muutokset menetetään. Hyväksymisesityksen tiedostot palautetaan muokkauksen aloitushetkeen, jos palautuspiste on käytettävissä; muuten säilytetään viimeksi tallennetut tiedostot.\n\nHaluatko sulkea muokkauksen?"
              )
            : !isDirty ||
              window.confirm(
                "Olet tehnyt sivulle muutoksia, joita ei ole tallennettu. Tehdyt muutokset menetetään, jos suljet muokkauksen. \n\nHaluatko poistua tallentamatta?"
              );
          if (vahvistettu) {
            await api.suljeHyvaksymisEsityksenMuokkaus({ oid: hyvaksymisesitys.oid, versio: hyvaksymisesitys.versio });
            await reloadProjekti();
            showSuccessMessage("Muokkauksen sulkeminen onnistui");
          }
        })()
      ),
    [
      api,
      hyvaksymisesitys.oid,
      hyvaksymisesitys.versio,
      isDirty,
      onAllekirjoittajanPaivitys,
      reloadProjekti,
      showSuccessMessage,
      withLoadingSpinner,
    ]
  );

  const lahetaHyvaksyttavaksi: SubmitHandler<HyvaksymisEsitysForm> = useCallback(
    (formData) =>
      withLoadingSpinner(
        (async () => {
          log.debug("tallenna tiedot ja lähetä hyväksyttäväksi");
          try {
            const convertedFormData = adaptFormDataForAPI(formData);
            await api.tallennaHyvaksymisEsitysJaLahetaHyvaksyttavaksi(convertedFormData);
            showSuccessMessage("Tallennus ja hyväksyttäväksi lähettäminen onnistui");
            reloadProjekti();
          } catch (error) {
            log.error("Virhe hyväksyntään lähetyksessä", error);
          }
        })()
      ),
    [api, reloadProjekti, showSuccessMessage, withLoadingSpinner]
  );

  const lahetaAllekirjoittajalle: SubmitHandler<HyvaksymisEsitysForm> = useCallback(
    (formData) =>
      withLoadingSpinner(
        (async () => {
          log.debug("tallenna tiedot ja lähetä allekirjoittajalle");
          try {
            const convertedFormData = adaptFormDataForAPI(formData);
            await api.tallennaHyvaksymisEsitysJaLahetaAllekirjoittajalle(convertedFormData);
            showSuccessMessage(
              onAllekirjoittajanPaivitys
                ? "Aineistolinkin päivityspyyntö lähetettiin projektipäällikölle hyväksyttäväksi."
                : "Aineistolinkin lähetyspyyntö lähetettiin projektipäällikölle hyväksyttäväksi."
            );
            reloadProjekti();
          } catch (error) {
            log.error("Virhe allekirjoittajalle lähetyksessä", error);
          }
        })()
      ),
    [api, onAllekirjoittajanPaivitys, reloadProjekti, showSuccessMessage, withLoadingSpinner]
  );

  const allekirjoittajaVastaanottajat = watch("muokattavaHyvaksymisEsitys.allekirjoittajaVastaanottajat") ?? [];

  if (variant === "allekirjoittaja") {
    return (
      <Section noDivider>
        <Stack justifyContent={{ md: "flex-end" }} direction={{ xs: "column", md: "row" }}>
          <Button
            type="button"
            disabled={lomakkeenAineistotEiKunnossa(
              suunnitelma,
              hyvaksymisesitys,
              muuAineistoVelhosta,
              linkitetynProjektinAineisto,
              aineistoKategoriat
            )}
            id="send_link_to_allekirjoittaja"
            primary
            onClick={() => {
              submitVariant.current = "allekirjoittaja";
              handleSubmit(() => setIsDialogOpen(true))();
            }}
          >
            {onAllekirjoittajanPaivitys ? "Lähetä päivitys hyväksyttäväksi" : "Lähetä linkki allekirjoittajalle"}
          </Button>
        </Stack>
        <LahetaHyvaksyttavaksiDialog
          open={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onConfirm={() => {
            setIsDialogOpen(false);
            handleSubmit(lahetaAllekirjoittajalle)();
          }}
          vastaanottajat={allekirjoittajaVastaanottajat}
          onPaivitys={onAllekirjoittajanPaivitys}
        />
      </Section>
    );
  }

  return (
    <Section noDivider>
      {hyvaksymisEsitysTiedostojaPuuttuu && <p>{HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT}</p>}
      <Stack justifyContent={{ md: "flex-end" }} direction={{ xs: "column", md: "row" }}>
        {hyvaksymisesitys.hyvaksymisEsitys?.hyvaksymisPaiva && (
          <Button id="save" style={{ float: "left" }} type="button" onClick={suljeMuokkaus}>
            Sulje muokkaus
          </Button>
        )}
        <Button id="save_draft" type="button" onClick={handleDraftSubmit(saveDraft)}>
          Tallenna Luonnos
        </Button>
        <Button
          type="button"
          disabled={
            hyvaksymisEsitysTiedostojaPuuttuu ||
            lomakkeenAineistotEiKunnossa(
              suunnitelma,
              hyvaksymisesitys,
              muuAineistoVelhosta,
              linkitetynProjektinAineisto,
              aineistoKategoriat
            )
          }
          id="save_and_send_for_acceptance"
          primary
          onClick={() => {
            submitVariant.current = "traficom";
            handleSubmit(lahetaHyvaksyttavaksi)();
          }}
        >
          {variant === "traficom" ? "Lähetä Hyväksyttäväksi Traficomiin" : "Lähetä Hyväksyttäväksi"}
        </Button>
      </Stack>
    </Section>
  );
}

function lomakkeenAineistotEiKunnossa(
  suunnitelma: { [key: string]: FormAineistoNew[] },
  hyvaksymisesitys: HyvaksymisEsityksenTiedot,
  muuAineistoVelhosta: AineistoInputNew[] | null | undefined,
  linkitetynProjektinAineisto: { [key: string]: FormAineistoNew[] },
  aineistoKategoriat: AineistoKategoriat
): boolean {
  const lomakkeenSuunnitelmaAineistoFlat = Object.values(suunnitelma).flat();
  const uusiSuunnitelmaAineisto = lomakkeenSuunnitelmaAineistoFlat?.some(
    (aineisto) => !hyvaksymisesitys.hyvaksymisEsitys?.suunnitelma?.some((a) => a.uuid === aineisto.uuid)
  );
  const uusiMuuAineistoVelhosta = !!muuAineistoVelhosta?.some(
    (aineisto) => !hyvaksymisesitys.hyvaksymisEsitys?.muuAineistoVelhosta?.some((a) => a.uuid === aineisto.uuid)
  );
  const suunnitelmaAineistojaTuomatta = !!hyvaksymisesitys.hyvaksymisEsitys?.suunnitelma?.some((aineisto) => !aineisto.tuotu);
  const suunnitelmaAineistoKategorisoimatta = lomakkeenSuunnitelmaAineistoFlat?.some(
    (aineisto) =>
      !aineisto.kategoriaId ||
      aineisto.kategoriaId === kategorisoimattomatId ||
      !aineistoKategoriat.listKategoriaIds().includes(aineisto.kategoriaId)
  );
  const velhoAineistojaTuomatta = !!hyvaksymisesitys.hyvaksymisEsitys?.muuAineistoVelhosta?.some((aineisto) => !aineisto.tuotu);

  const lomakkeenlinkitetynProjektinAineistoFlat = Object.values(linkitetynProjektinAineisto).flat();
  const uusilinkitetynProjektinAineisto = lomakkeenlinkitetynProjektinAineistoFlat?.some(
    (aineisto) => !hyvaksymisesitys.hyvaksymisEsitys?.linkitetynProjektinAineisto?.some((a) => a.uuid === aineisto.uuid)
  );
  const linkitetynProjektinAineistojaTuomatta = !!hyvaksymisesitys.hyvaksymisEsitys?.linkitetynProjektinAineisto?.some(
    (aineisto) => !aineisto.tuotu
  );
  const linkitetynProjektinAineistoKategorisoimatta = lomakkeenlinkitetynProjektinAineistoFlat?.some(
    (aineisto) =>
      !aineisto.kategoriaId ||
      aineisto.kategoriaId === kategorisoimattomatId ||
      !aineistoKategoriat.listKategoriaIds().includes(aineisto.kategoriaId)
  );

  return (
    uusiSuunnitelmaAineisto ||
    uusiMuuAineistoVelhosta ||
    suunnitelmaAineistojaTuomatta ||
    velhoAineistojaTuomatta ||
    suunnitelmaAineistoKategorisoimatta ||
    uusilinkitetynProjektinAineisto ||
    linkitetynProjektinAineistojaTuomatta ||
    linkitetynProjektinAineistoKategorisoimatta
  );
}
