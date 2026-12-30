// Contains code generated or recommended by Amazon Q
import {
  AsianTila,
  HyvaksymisEsityksenLahetyskohde,
  HyvaksymisEsityksenTiedot,
  HyvaksymisTila,
  LadattuTiedostoNew,
  SahkopostiVastaanottaja,
} from "@services/api";
import { FormProvider, useForm } from "react-hook-form";
import {
  HyvaksymisEsitysForm,
  adaptLadatutTiedostotNewToInput,
  getDefaultValuesForForm,
  transformHyvaksymisEsitysFormToTallennaHyvaksymisEsitysInput,
} from "./hyvaksymisEsitysFormUtil";
import HyvaksymisEsitysTiedosto from "./LomakeComponents/HyvaksymisEsitysTiedosto";
import useSnackbars from "src/hooks/useSnackbars";
import useLoadingSpinner from "src/hooks/useLoadingSpinner";
import HyvaksyTaiPalautaPainikkeet from "./LomakeComponents/HyvaksyTaiPalautaPainikkeet";
import useKayttoOikeudet from "src/hooks/useKayttoOikeudet";
import Section from "@components/layout/Section2";
import Notification, { NotificationType } from "@components/notification/Notification";
import ProjektiPageLayout from "@components/projekti/ProjektiPageLayout";
import useApi from "src/hooks/useApi";
import Button from "@components/button/Button";
import useSpinnerAndSuccessMessage from "src/hooks/useSpinnerAndSuccessMessage";
import useHyvaksymisEsitys from "src/hooks/useHyvaksymisEsitys";
import { H2, H3, H4, H5 } from "@components/Headings";
import { formatDate, formatDateTimeIfExistsAndValidOtherwiseDash } from "common/util/dateUtils";
import HassuGrid from "@components/HassuGrid";
import HassuGridItem from "@components/HassuGridItem";
import useTranslation from "next-translate/useTranslation";
import TiedostoComponent from "@components/tiedosto";
import HassuAccordion from "@components/HassuAccordion";
import React, { Key, useEffect, useMemo, useRef, useState } from "react";
import { kuntametadata } from "common/kuntametadata";
import SectionContent from "@components/layout/SectionContent";
import { lahetysTila } from "src/util/aloitusKuulutusUtil";
import { ColumnDef, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import HassuTable from "@components/table/HassuTable";
import { getAineistoKategoriat } from "common/aineistoKategoriat";
import { NestedAineistoAccordion } from "@components/NestedAineistoAccordion";
import { AccordionToggleButton } from "@components/projekti/common/Aineistot/AccordionToggleButton";
import ExtLink from "@components/ExtLink";
import LadattavaTiedostoComponent from "@components/LadattavatTiedostot/LadattavaTiedosto";
import { nyt, parseDate } from "backend/src/util/dateUtil";
import ButtonLink from "@components/button/ButtonLink";
import DownloadIcon from "@mui/icons-material/Download";
import AsianhallintaStatusNotification from "./LomakeComponents/AsianhallintaStatusNotification";
import { projektiOnEpaaktiivinen } from "src/util/statusUtil";
import log from "loglevel";
import {
  hyvaksymisEsitysSchema,
  HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN,
  HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT,
} from "common/schema/hyvaksymisEsitysSchema";
import { ValidationMode } from "common/ProjektiValidationContext";
import { TestType } from "common/schema/common";
import { ValidationError } from "yup";
import { Stack } from "@mui/system";

export default function HyvaksymisEsitysLukutila({
  hyvaksymisEsityksenTiedot,
}: Readonly<{ hyvaksymisEsityksenTiedot: HyvaksymisEsityksenTiedot }>) {
  const { mutate: reloadData } = useHyvaksymisEsitys();
  const { oid, versio, hyvaksymisEsitys, muokkauksenVoiAvata, perustiedot, tuodutTiedostot } = hyvaksymisEsityksenTiedot;
  const projektiOnAktiivinen = !projektiOnEpaaktiivinen(hyvaksymisEsityksenTiedot);
  const odottaaHyvaksyntaa =
    projektiOnAktiivinen && hyvaksymisEsityksenTiedot.hyvaksymisEsitys?.tila === HyvaksymisTila.ODOTTAA_HYVAKSYNTAA;
  const odottaaAllekirjoittajanHyvaksyntaa =
    odottaaHyvaksyntaa && hyvaksymisEsitys?.lahetyskohde === HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA;
  const odottaaTraficominHyvaksyntaa = odottaaHyvaksyntaa && !odottaaAllekirjoittajanHyvaksyntaa;
  const allekirjoittajanLinkkiHyvaksytty =
    hyvaksymisEsitys?.tila === HyvaksymisTila.HYVAKSYTTY &&
    hyvaksymisEsitys.lahetyskohde === HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA;
  const invalidPoistumisPaiva =
    !hyvaksymisEsityksenTiedot.hyvaksymisEsitys?.poistumisPaiva ||
    parseDate(hyvaksymisEsityksenTiedot.hyvaksymisEsitys.poistumisPaiva).isBefore(nyt(), "day");
  const asianhallintaVaarassaTilassa =
    !hyvaksymisEsityksenTiedot.asianhallinta?.inaktiivinen && hyvaksymisEsityksenTiedot.ashaTila !== AsianTila.VALMIS_VIENTIIN;
  const { data: nykyinenKayttaja } = useKayttoOikeudet();
  const naytaHyvaksyntaPainikkeet = projektiOnAktiivinen && (odottaaHyvaksyntaa || allekirjoittajanLinkkiHyvaksytty);
  const hyvaksymisEsitysTiedostojaPuuttuu =
    hyvaksymisEsityksenTiedot.julkaistunLahetyskohde === HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA &&
    (hyvaksymisEsitys?.hyvaksymisEsitys?.length ?? 0) < HYVAKSYMISESITYKSEN_TIEDOSTOJA_VAHINTAAN;
  const [expandedAineisto, setExpandedAineisto] = useState<Key[]>([]);
  const api = useApi();
  const { withLoadingSpinner } = useLoadingSpinner();
  const { showSuccessMessage, showErrorMessage } = useSnackbars();
  const avaaMuokkaus = useSpinnerAndSuccessMessage(async () => {
    await api.avaaHyvaksymisEsityksenMuokkaus({ oid, versio });
    await reloadData();
  }, "Muokkauksen avaaminen onnistui");

  const lahetaTallennettuHyvaksyttavaksi = () => {
    const formData = getDefaultValuesForForm(hyvaksymisEsityksenTiedot);
    formData.muokattavaHyvaksymisEsitys.vastaanottajat = hyvaksymisEsitys?.vastaanottajat?.map(({ sahkoposti }) => ({ sahkoposti })) ?? [];
    try {
      hyvaksymisEsitysSchema.validateSync(transformHyvaksymisEsitysFormToTallennaHyvaksymisEsitysInput(formData), {
        context: {
          validationMode: { current: ValidationMode.PUBLISH },
          testType: TestType.BACKEND,
          submitVariant: { current: "traficom" },
          vaadiKaksiHyvaksymisEsitysTiedostoa: true,
        },
      });
    } catch (error) {
      if (!(error instanceof ValidationError)) {
        throw error;
      }
      showErrorMessage("Korjaa Traficom-lähetyksen puuttuvat tai virheelliset tiedot muokkaustilassa ennen hyväksyttäväksi lähettämistä.");
      return;
    }
    void withLoadingSpinner(
      (async () => {
        try {
          await api.lahetaTallennettuHyvaksymisEsitysHyvaksyttavaksi({ oid, versio });
          await reloadData();
          showSuccessMessage("Hyväksymisesitys lähetettiin projektipäällikölle hyväksyttäväksi.");
        } catch (error) {
          log.error("Hyväksymisesityksen lähettäminen hyväksyttäväksi epäonnistui", error);
          showErrorMessage("Lähettämisen tilaa ei voitu varmistaa. Lataa sivu uudelleen ja tarkista tilanne ennen uutta yritystä.");
        }
      })()
    );
  };

  const { t } = useTranslation("common");

  const kuntaMuistutukset = useMemo(() => {
    const kunnat = perustiedot.kunnat ?? [];
    return kunnat.reduce<Record<string, LadattuTiedostoNew[]>>((acc, kunta) => {
      acc[kunta] =
        hyvaksymisEsitys?.muistutukset
          ?.filter((muistutus) => muistutus.kunta === kunta)
          .map<LadattuTiedostoNew>(({ kunta, __typename, ...ladattavaTiedosto }) => ({
            __typename: "LadattuTiedostoNew",
            ...ladattavaTiedosto,
          })) ?? [];
      return acc;
    }, {});
  }, [hyvaksymisEsitys?.muistutukset, perustiedot.kunnat]);

  const { kategoriat, kategoriaIdt } = useMemo(() => {
    const kategoria = getAineistoKategoriat({ projektiTyyppi: perustiedot.projektiTyyppi });
    return { kategoriat: kategoria.listKategoriat(), kategoriaIdt: kategoria.listKategoriaIds() };
  }, [perustiedot.projektiTyyppi]);

  const url = hyvaksymisEsitys?.hash
    ? `${window?.location?.protocol}//${window?.location?.host}/suunnitelma/${oid}/hyvaksymisesitysaineistot?hash=${hyvaksymisEsitys.hash}`
    : undefined;

  const laskutustiedot = hyvaksymisEsitys?.laskutustiedot;

  return (
    <ProjektiPageLayout
      title="Hyväksymisesitys"
      contentAsideTitle={
        muokkauksenVoiAvata ? (
          <Button onClick={avaaMuokkaus} id="avaa_hyvaksymisesityksen_muokkaus_button">
            Muokkaa
          </Button>
        ) : (
          <></>
        )
      }
    >
      {projektiOnAktiivinen && (
        <AsianhallintaStatusNotification
          asianhallinta={hyvaksymisEsityksenTiedot.asianhallinta}
          ashaTila={hyvaksymisEsityksenTiedot.ashaTila}
          sivunVaiheOnAktiivinen={hyvaksymisEsityksenTiedot.vaiheOnAktiivinen}
          vaiheOnMuokkaustilassa={hyvaksymisEsityksenTiedot.hyvaksymisEsitys?.tila == HyvaksymisTila.MUOKKAUS}
          kayttoOikeudet={hyvaksymisEsityksenTiedot.kayttoOikeudet}
          suunnittelustaVastaavaViranomainen={hyvaksymisEsityksenTiedot.perustiedot.vastuuorganisaatio}
        />
      )}
      {projektiOnAktiivinen && hyvaksymisEsitys?.hyvaksymisPaiva && (
        <Section noDivider>
          <Notification type={NotificationType.INFO_GREEN}>
            {hyvaksymisEsityksenTiedot.julkaistunLahetyskohde === HyvaksymisEsityksenLahetyskohde.ALLEKIRJOITTAJA
              ? "Aineistolinkin lähettäminen allekirjoittajalle on hyväksytty"
              : "Hyväksymisesitys on lähetetty vastaanottajalle"}{" "}
            {formatDate(hyvaksymisEsitys.hyvaksymisPaiva)}: <ExtLink href={url}>{url}</ExtLink>
          </Notification>
        </Section>
      )}
      {odottaaHyvaksyntaa && nykyinenKayttaja?.onProjektipaallikkoTaiVarahenkilo && !invalidPoistumisPaiva && (
        <Section noDivider>
          <Notification type={NotificationType.WARN}>
            {odottaaAllekirjoittajanHyvaksyntaa
              ? "Aineistolinkin lähettäminen allekirjoittajalle odottaa hyväksyntää. Tarkista hyväksymisesitys ja hyväksy linkin lähettäminen tai palauta esitys korjattavaksi."
              : "Hyväksymisesitys odottaa hyväksyntää. Tarkista hyväksymisesitys ja a) hyväksy tai b) palauta hyväksymisesitys korjattavaksi, jos havaitset puutteita tai virheen."}
          </Notification>
        </Section>
      )}
      {odottaaHyvaksyntaa && nykyinenKayttaja?.onProjektipaallikkoTaiVarahenkilo && invalidPoistumisPaiva && (
        <Section noDivider>
          <Notification type={NotificationType.ERROR}>
            Hyväksymisesityksen Voimassaoloaika päättyy -päivämäärä on menneisyydessä. Hyväksymisesitystä ei voi hyväksyä. Palauta
            hyväksymisesitys muokattavaksi, jotta päivämäärä voidaan korjata.
          </Notification>
        </Section>
      )}
      {odottaaHyvaksyntaa && nykyinenKayttaja?.omaaMuokkausOikeuden && !nykyinenKayttaja.onProjektipaallikkoTaiVarahenkilo && (
        <Section noDivider>
          <Notification type={NotificationType.WARN}>
            Hyväksymisesitys on hyväksyttävänä projektipäälliköllä. Jos hyväksymisesitystä tarvitsee muokata, ota yhteysprojektipäällikköön.
          </Notification>
        </Section>
      )}
      <Section>
        <H2>Hyväksymisesityksen sisältö</H2>
        <H5 sx={{ mt: 12 }}>Voimassaoloaika päättyy</H5>
        <p>{hyvaksymisEsitys?.poistumisPaiva ? formatDate(hyvaksymisEsitys?.poistumisPaiva) : "-"}</p>
      </Section>
      <Section noDivider>
        <H3>Viesti vastaanottajalle</H3>
        {hyvaksymisEsitys?.kiireellinen && <H5>Pyydetään kiireellistä käsittelyä</H5>}
        <>
          <H5>Lisätiedot</H5>
          <p>{hyvaksymisEsitys?.lisatiedot || "-"}</p>
        </>
      </Section>
      <Section>
        <H3>Päätöksen hyväksymisen laskutustiedot</H3>
        <HassuGrid cols={3} sx={{ width: { lg: "70%", sm: "100%" }, rowGap: 0, marginTop: "2em", marginBottom: "2.5em" }}>
          <HassuGridItem colSpan={1}>
            <H5>Suunnitelman nimi</H5>
            <p>{perustiedot.suunnitelmanNimi || "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={2}>
            <H5>Asiatunnus</H5>
            <p>{perustiedot.asiatunnus || "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={1}>
            <H5>Vastuuorganisaatio</H5>
            <p>{perustiedot.vastuuorganisaatio ? t(`viranomainen.${perustiedot.vastuuorganisaatio}`) : "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={2}>
            <H5>Y-tunnus</H5>
            <p>{perustiedot.yTunnus || "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={1}>
            <H5>OVT-tunnus</H5>
            <p>{laskutustiedot?.ovtTunnus || "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={2}>
            <H5>Verkkolaskuoperaattorin välittäjätunnus</H5>
            <p>{laskutustiedot?.verkkolaskuoperaattorinTunnus || "-"}</p>
          </HassuGridItem>
          <HassuGridItem colSpan={3}>
            <H5>Viitetieto</H5>
            <p>{laskutustiedot?.viitetieto || "-"}</p>
          </HassuGridItem>
        </HassuGrid>
      </Section>
      <Section className="mb-4">
        <H2>Hyväksymisesitykseen liitettävä aineisto</H2>
        <H5 style={{ marginBottom: "0.5em" }}>Linkki hyväksymisesityksen aineistoon</H5>
        {url ? <ExtLink href={url}>{url}</ExtLink> : <p>-</p>}
        {allekirjoittajanLinkkiHyvaksytty && projektiOnAktiivinen && muokkauksenVoiAvata && nykyinenKayttaja?.omaaMuokkausOikeuden ? (
          <HyvaksymisEsitysTiedostoAutoSave key={versio} tiedot={hyvaksymisEsityksenTiedot} />
        ) : (
          hyvaksymisEsitys?.hyvaksymisEsitys && (
            <>
              <H3>Hyväksymisesitys</H3>
              <ul style={{ listStyle: "none" }}>
                {hyvaksymisEsitys.hyvaksymisEsitys.map((tiedosto, index) => (
                  <li key={index}>
                    <TiedostoComponent tiedosto={tiedosto} />
                  </li>
                ))}
              </ul>
            </>
          )
        )}
        {hyvaksymisEsitys?.suunnitelma && (
          <>
            <H3>Suunnitelma</H3>
            <AccordionToggleButton
              expandedAineisto={expandedAineisto}
              setExpandedAineisto={setExpandedAineisto}
              aineistoKategoriaIds={kategoriaIdt}
            />
            <NestedAineistoAccordion
              kategoriat={kategoriat}
              aineisto={hyvaksymisEsitys.suunnitelma}
              paakategoria
              expandedState={[expandedAineisto, setExpandedAineisto]}
            />
          </>
        )}
      </Section>
      <Section className="pt-8">
        <H2>Vuorovaikutus</H2>
        <SectionContent>
          <H4>Muistutukset ({hyvaksymisEsitys?.muistutukset?.length ?? 0})</H4>
          <HassuAccordion
            style={{ marginTop: "0.5em" }}
            items={Object.keys(kuntaMuistutukset).map((kunta) => ({
              id: kunta,
              title: (
                <H5 sx={{ margin: 0 }}>
                  {kuntametadata.nameForKuntaId(parseInt(kunta), "fi")} ({kuntaMuistutukset[kunta]?.length ?? 0})
                </H5>
              ),
              content: kuntaMuistutukset[kunta]?.length ? (
                <ul style={{ listStyle: "none" }}>
                  {kuntaMuistutukset[kunta]?.map((tiedosto, index) => (
                    <li key={index}>
                      <TiedostoComponent tiedosto={tiedosto} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div>Ei muistutuksia</div>
              ),
            }))}
          />
          <HassuAccordion
            items={[
              {
                id: "2",
                title: <H4 sx={{ margin: 0 }}>Lausunnot</H4>,
                content: hyvaksymisEsitys?.lausunnot?.length ? (
                  <ul style={{ listStyle: "none" }}>
                    {hyvaksymisEsitys.lausunnot?.map((tiedosto, index) => (
                      <li key={index}>
                        <TiedostoComponent tiedosto={tiedosto} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div>Ei aineistoja</div>
                ),
              },
              {
                id: "3",
                title: <H4 sx={{ margin: 0 }}>Maanomistajaluettelo</H4>,
                content:
                  hyvaksymisEsitys?.maanomistajaluettelo?.length || tuodutTiedostot.maanomistajaluettelo?.length ? (
                    <ul style={{ listStyle: "none" }}>
                      {tuodutTiedostot.maanomistajaluettelo?.map((tiedosto, index) => (
                        <li key={index}>
                          <LadattavaTiedostoComponent tiedosto={tiedosto} />
                        </li>
                      ))}
                      {hyvaksymisEsitys?.maanomistajaluettelo?.map((tiedosto, index) => (
                        <li key={index}>
                          <TiedostoComponent tiedosto={tiedosto} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div>Ei aineistoja</div>
                  ),
              },
              {
                id: "4",
                title: <H4 sx={{ margin: 0 }}>Kuulutukset ja kutsu vuorovaikutukseen</H4>,
                content:
                  hyvaksymisEsitys?.kuulutuksetJaKutsu?.length || tuodutTiedostot.kuulutuksetJaKutsu?.length ? (
                    <ul style={{ listStyle: "none" }}>
                      {tuodutTiedostot.kuulutuksetJaKutsu?.map((tiedosto, index) => (
                        <li key={index}>
                          <LadattavaTiedostoComponent tiedosto={tiedosto} />
                        </li>
                      ))}
                      {hyvaksymisEsitys?.kuulutuksetJaKutsu?.map((tiedosto, index) => (
                        <li key={index}>
                          <TiedostoComponent tiedosto={tiedosto} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div>Ei aineistoja</div>
                  ),
              },
            ]}
          />
        </SectionContent>
      </Section>
      <Section>
        <SectionContent>
          <H2>Muu tekninen aineisto</H2>
          <HassuAccordion
            items={[
              {
                id: "2",
                title: <H3 sx={{ margin: 0 }}>Projektivelho ({hyvaksymisEsitys?.muuAineistoVelhosta?.length ?? 0})</H3>,
                content: hyvaksymisEsitys?.muuAineistoVelhosta?.length ? (
                  <ul style={{ listStyle: "none" }}>
                    {hyvaksymisEsitys.muuAineistoVelhosta?.map((tiedosto, index) => (
                      <li key={index}>
                        <TiedostoComponent tiedosto={tiedosto} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div>Ei aineistoja</div>
                ),
              },
              {
                id: "3",
                title: <H3 sx={{ margin: 0 }}>Omalta koneelta ({hyvaksymisEsitys?.muuAineistoKoneelta?.length ?? 0})</H3>,
                content: hyvaksymisEsitys?.muuAineistoKoneelta?.length ? (
                  <ul style={{ listStyle: "none" }}>
                    {hyvaksymisEsitys.muuAineistoKoneelta?.map((tiedosto, index) => (
                      <li key={index}>
                        <TiedostoComponent tiedosto={tiedosto} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div>Ei aineistoja</div>
                ),
              },
              {
                id: "4",
                title: (
                  <H3 sx={{ marginBottom: 2 }}>
                    Liittyvän suunnitelman aineisto ({hyvaksymisEsitys?.linkitetynProjektinAineisto?.length ?? 0})
                  </H3>
                ),
                content: hyvaksymisEsitys?.linkitetynProjektinAineisto?.length ? (
                  <>
                    <AccordionToggleButton
                      expandedAineisto={expandedAineisto}
                      setExpandedAineisto={setExpandedAineisto}
                      aineistoKategoriaIds={kategoriaIdt}
                    />
                    <NestedAineistoAccordion
                      kategoriat={kategoriat}
                      aineisto={hyvaksymisEsitys?.linkitetynProjektinAineisto}
                      paakategoria
                      expandedState={[expandedAineisto, setExpandedAineisto]}
                    />
                  </>
                ) : (
                  <div>Ei aineistoja</div>
                ),
              },
            ]}
          />
        </SectionContent>
      </Section>
      {projektiOnAktiivinen && (
        <Section>
          <ButtonLink
            disabled={!hyvaksymisEsitys?.aineistopaketti}
            href={hyvaksymisEsitys?.aineistopaketti ? "/" + hyvaksymisEsitys.aineistopaketti : undefined}
          >
            Lataa kaikki
            <DownloadIcon className="ml-2" />
          </ButtonLink>
          {!hyvaksymisEsitys?.aineistopaketti && <p className="text-red">Aineistopaketin luominen on vielä kesken.</p>}
        </Section>
      )}
      {odottaaHyvaksyntaa && (
        <Section>
          <H2>Hyväksymisesityksen sisällön esikatselu</H2>
          <Notification type={NotificationType.INFO_GRAY}>Esikatsele hyväksymisesitys ennen sen hyväksymistä.</Notification>
          <ButtonLink
            target="_blank"
            href={`/yllapito/projekti/${oid}/esikatsele-hyvaksyttava-hyvaksymisesitys`}
            endIcon="external-link-alt"
          >
            Aineiston esikatselu
          </ButtonLink>
        </Section>
      )}
      {(hyvaksymisEsitys?.allekirjoittajaVastaanottajat || naytaHyvaksyntaPainikkeet) && (
        <Section>
          <H2>Hyväksymisesityksen aineistolinkin lähettäminen allekirjoittajalle</H2>
          <SectionContent>
            <IlmoituksenVastaanottajatTable vastaanottajat={hyvaksymisEsitys?.allekirjoittajaVastaanottajat ?? []} />
          </SectionContent>
          {naytaHyvaksyntaPainikkeet && (
            <HyvaksyTaiPalautaPainikkeet
              variant="allekirjoittaja"
              oid={oid}
              versio={versio}
              vastaanottajat={hyvaksymisEsitys?.allekirjoittajaVastaanottajat ?? []}
              invalidPoistumisPaiva={invalidPoistumisPaiva}
              onHyvaksyntavuorossa={odottaaAllekirjoittajanHyvaksyntaa && !!nykyinenKayttaja?.onProjektipaallikkoTaiVarahenkilo}
            />
          )}
        </Section>
      )}
      {(hyvaksymisEsitys?.vastaanottajat || naytaHyvaksyntaPainikkeet) && (
        <Section>
          <H2>Hyväksymisesityksen lähettäminen Traficomiin</H2>
          <SectionContent>
            <IlmoituksenVastaanottajatTable vastaanottajat={hyvaksymisEsitys?.vastaanottajat ?? []} />
          </SectionContent>
          {naytaHyvaksyntaPainikkeet && allekirjoittajanLinkkiHyvaksytty ? (
            <Section noDivider>
              {hyvaksymisEsitysTiedostojaPuuttuu && <p>{HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT}</p>}
              <Stack direction={["column", "column", "row"]} justifyContent={[undefined, undefined, "flex-end"]}>
                <Button
                  type="button"
                  id="send_saved_for_acceptance"
                  primary
                  disabled={!nykyinenKayttaja?.omaaMuokkausOikeuden || hyvaksymisEsitysTiedostojaPuuttuu}
                  onClick={lahetaTallennettuHyvaksyttavaksi}
                >
                  Lähetä hyväksyttäväksi Traficomiin
                </Button>
              </Stack>
            </Section>
          ) : naytaHyvaksyntaPainikkeet ? (
            <>
              {odottaaTraficominHyvaksyntaa && hyvaksymisEsitysTiedostojaPuuttuu && <p>{HYVAKSYMISESITYKSEN_TIEDOSTOT_PUUTTUVAT}</p>}
              <HyvaksyTaiPalautaPainikkeet
                variant="traficom"
                oid={oid}
                versio={versio}
                vastaanottajat={hyvaksymisEsitys?.vastaanottajat ?? []}
                invalidPoistumisPaiva={invalidPoistumisPaiva}
                asianhallintaVaarassaTilassa={asianhallintaVaarassaTilassa}
                hyvaksymisEsitysTiedostojaPuuttuu={hyvaksymisEsitysTiedostojaPuuttuu}
                onHyvaksyntavuorossa={odottaaTraficominHyvaksyntaa && !!nykyinenKayttaja?.onProjektipaallikkoTaiVarahenkilo}
              />
            </>
          ) : null}
        </Section>
      )}
    </ProjektiPageLayout>
  );
}

const columns: ColumnDef<SahkopostiVastaanottaja>[] = [
  { accessorKey: "sahkoposti", id: "sahkoposti", header: "Sähköpostiosoite" },
  {
    accessorFn: (vo) => lahetysTila(vo),
    id: "ilmoituksenTila",
    header: "Ilmoituksen tila",
    cell: (info) => {
      const value = info.getValue() as string;
      return (
        <div
          style={{
            borderStyle: "solid",
            borderWidth: 1,
            width: "fit-content",
            padding: 3,
            paddingLeft: "2em",
            paddingRight: "2em",
            borderRadius: 5,
            backgroundColor: info.getValue() == "Ei lähetetty" ? "lightgrey" : "#F5FFEF",
          }}
        >
          {value || "-"}
        </div>
      );
    },
  },
  {
    accessorFn: (vo) => formatDateTimeIfExistsAndValidOtherwiseDash(vo.lahetetty),
    id: "lahetysAika",
    header: "Lähetysaika",
  },
];

export function IlmoituksenVastaanottajatTable(props: Readonly<{ vastaanottajat: SahkopostiVastaanottaja[] }>) {
  const table = useReactTable({
    columns,
    getCoreRowModel: getCoreRowModel(),
    data: props.vastaanottajat,
    enableSorting: false,
    defaultColumn: { cell: (cell) => cell.getValue() || "-" },
    state: { pagination: undefined },
  });

  return <HassuTable table={table} />;
}

function HyvaksymisEsitysTiedostoAutoSave({ tiedot }: Readonly<{ tiedot: HyvaksymisEsityksenTiedot }>) {
  const { oid, versio, hyvaksymisEsitys } = tiedot;
  const tiedostot = hyvaksymisEsitys?.hyvaksymisEsitys;
  const form = useForm<HyvaksymisEsitysForm>({ defaultValues: getDefaultValuesForForm(tiedot) });
  const fields = form.watch("muokattavaHyvaksymisEsitys.hyvaksymisEsitys");
  const api = useApi();
  const { mutate: reloadData } = useHyvaksymisEsitys();
  const { withLoadingSpinner } = useLoadingSpinner();
  const { showSuccessMessage, showErrorMessage } = useSnackbars();
  const savedFields = useMemo(() => adaptLadatutTiedostotNewToInput(tiedostot), [tiedostot]);
  const sentSignature = useRef(JSON.stringify(savedFields));

  useEffect(() => {
    const updatedFields = fields ?? [];
    const signature = JSON.stringify(updatedFields.map(({ nimi, uuid }) => ({ nimi, uuid })));
    if (sentSignature.current === signature) {
      return;
    }
    sentSignature.current = signature;
    void withLoadingSpinner(
      (async () => {
        try {
          await api.lataaAllekirjoitettuHyvaksymisEsitys({
            oid,
            versio,
            hyvaksymisEsitys: updatedFields.map(({ nimi, uuid, tiedosto }) => ({ nimi, uuid, tiedosto })),
          });
          await reloadData();
          showSuccessMessage("Hyväksymisesityksen tiedostot tallennettu.");
        } catch (error) {
          sentSignature.current = JSON.stringify(savedFields);
          form.setValue("muokattavaHyvaksymisEsitys.hyvaksymisEsitys", savedFields);
          showErrorMessage("Tiedostojen tallentaminen tai tietojen päivittäminen epäonnistui. Lataa sivu uudelleen.");
          log.error("Hyväksymisesityksen tiedostojen tallentaminen tai tietojen päivittäminen epäonnistui", error);
        }
      })()
    );
  }, [api, fields, form, oid, reloadData, savedFields, showErrorMessage, showSuccessMessage, versio, withLoadingSpinner]);

  return (
    <FormProvider {...form}>
      <HyvaksymisEsitysTiedosto tiedostot={tiedostot} />
    </FormProvider>
  );
}
