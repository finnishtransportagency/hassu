// Contains code generated or recommended by Amazon Q
import React, { useCallback, FunctionComponent } from "react";
import { ProjektiLisatiedolla } from "common/ProjektiValidationContext";
import ProjektiConsumer from "@components/projekti/ProjektiConsumer";
import Section from "@components/layout/Section2";
import { TiedottaminenPageLayout } from "@components/projekti/tiedottaminen/TiedottaminenPageLayout";
import { H2 } from "@components/Headings";
import ContentSpacer from "@components/layout/ContentSpacer";
import { Stack } from "@mui/system";
import { GrayBackgroundText } from "@components/projekti/GrayBackgroundText";
import { formatKiinteistotunnusForDisplay } from "common/util/formatKiinteistotunnus";
import { useProjektinTiedottaminen } from "src/hooks/useProjektinTiedottaminen";
import TiedotettavaHaitari, { GetTiedotettavaFunc } from "@components/projekti/tiedottaminen/TiedotettavaHaitari";
import { Muistuttaja } from "@services/api";
import useApi from "src/hooks/useApi";
import { ColumnDef } from "@tanstack/react-table";
import { formatDateTime } from "common/util/dateUtils";
import ButtonLink from "@components/button/ButtonLink";
import { PaivamaaraTila } from "@components/PaivamaaraTila";
import { ViimeisinLahetysHeader } from "@components/projekti/tiedottaminen/ViimeisinLahetysHeader";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

export default function Muistuttajat() {
  return (
    <ProjektiConsumer useProjektiOptions={{ revalidateOnMount: true }}>
      {(projekti) => <MuistuttajatPage projekti={projekti} />}
    </ProjektiConsumer>
  );
}

const columnsSuomifi: ColumnDef<Muistuttaja>[] = [
  {
    header: "Kiinteistötunnus",
    accessorFn: (row) => formatKiinteistotunnusForDisplay(row.kiinteistotunnus),
    id: "kiinteistotunnus_suomifi",
    meta: {
      widthFractions: 2,
      minWidth: 140,
    },
  },
  {
    header: "Nimi",
    accessorKey: "nimi",
    id: "muistuttajan_nimi",
    meta: {
      widthFractions: 3,
      minWidth: 160,
    },
  },
  {
    header: "Osoite",
    accessorKey: "jakeluosoite",
    id: "postiosoite",
    meta: {
      widthFractions: 3,
      minWidth: 400,
    },
    cell: (c) => {
      const value = [c.getValue() ?? "", c.row.original.postinumero ?? "", c.row.original.paikkakunta ?? ""].join(" ").trim();
      return value || "-";
    },
  },
  {
    header: "Muistutusaika",
    accessorFn: ({ lisatty }) => (lisatty ? formatDateTime(lisatty) : null),
    id: "muistutusaika",
    meta: {
      widthFractions: 3,
      minWidth: 140,
    },
  },
  {
    header: () => <ViimeisinLahetysHeader />,
    accessorKey: "viimeisinLahetysaika",
    id: "viimeisinlahetysaika",
    meta: {
      widthFractions: 2,
      minWidth: 200,
    },
    cell: (c) => {
      const value = c.getValue() as string | null;
      const { viimeisinTila, hasTunnus, viimeisinLahetysTapa } = c.row.original;
      return <PaivamaaraTila pvm={value} tila={viimeisinTila} hasTunnus={hasTunnus} lahetysTapa={viimeisinLahetysTapa} />;
    },
  },
];

const columnsMuut: ColumnDef<Muistuttaja>[] = [
  {
    header: "Kiinteistötunnus",
    accessorFn: (row) => formatKiinteistotunnusForDisplay(row.kiinteistotunnus),
    id: "kiinteistotunnus_muut",
    meta: {
      widthFractions: 2,
      minWidth: 140,
    },
  },
  {
    header: "Nimi",
    accessorKey: "nimi",
    id: "muistuttajan_nimi",
    meta: {
      widthFractions: 3,
      minWidth: 160,
    },
  },
  {
    header: "Postiosoite",
    accessorKey: "jakeluosoite",
    id: "postiosoite",
    meta: {
      widthFractions: 3,
      minWidth: 160,
    },
  },
  {
    header: "Postinumero",
    accessorKey: "postinumero",
    id: "postinumero",
    meta: {
      widthFractions: 2,
      minWidth: 120,
    },
  },
  {
    header: "Postitoimipaikka",
    accessorKey: "paikkakunta",
    id: "postitoimipaikka",
    meta: {
      widthFractions: 2,
      minWidth: 140,
    },
  },
  {
    header: "Sähköposti",
    accessorKey: "sahkoposti",
    id: "sahkoposti",
    meta: {
      widthFractions: 3,
      minWidth: 160,
    },
  },
  {
    header: "Tiedotustapa",
    accessorKey: "tiedotustapa",
    id: "tiedotustapa",
    meta: {
      widthFractions: 2,
      minWidth: 160,
    },
  },
];

const MuistuttajatPage: FunctionComponent<{ projekti: ProjektiLisatiedolla }> = ({ projekti }) => {
  const { data: projektinTiedottaminen } = useProjektinTiedottaminen();

  const api = useApi();

  const getMuistuttajatCallback = useCallback<GetTiedotettavaFunc<Muistuttaja>>(
    async (oid, muutOmistajat, query, from, size) => {
      const response = await api.haeMuistuttajat(oid, muutOmistajat, query, from, size);
      return { hakutulosMaara: response.hakutulosMaara, tiedotettavat: response.muistuttajat };
    },
    [api]
  );

  return (
    <TiedottaminenPageLayout projekti={projekti}>
      <Section noDivider>
        <ContentSpacer>
          <Stack direction="row" flexWrap="wrap" alignItems="start" justifyContent="space-between">
            <H2>Muistuttajien tiedottaminen</H2>
            <ButtonLink href={`/api/projekti/${projekti.oid}/excel?kiinteisto=false`} target="_blank" download>
              Vie Exceliin
            </ButtonLink>
          </Stack>
          <p>
            Tunnistautuneiden muistuttajien yhteystiedot kerätään järjestelmään ja heille lähetetään ilmoitus hyväksymispäätöksestä
            järjestelmän kautta automaattisesti. Tämän sivun vastaanottajalista viedään automaattisesti asianhallintaan, kun kuulutus
            hyväksytään julkaistavaksi. Tämä koskee myös tälle sivulle kerättyjen tunnistautumattomien muistuttajien tietoja.
          </p>
          <GrayBackgroundText>
            <p>
              Muistuttajia on yhteensä <b>{projektinTiedottaminen?.muistuttajaMaara ?? 0} henkilöä</b>.
              {!!projektinTiedottaminen?.muutMuistuttajaMaara && (
                <>
                  {" "}
                  Muilla tavoin tiedotettavia on <b>{projektinTiedottaminen.muutMuistuttajaMaara} henkilöä</b>, heitä täytyy tiedottaa
                  järjestelmän ulkopuolella.
                </>
              )}
            </p>
          </GrayBackgroundText>
        </ContentSpacer>
        <TiedotettavaHaitari
          oid={projekti.oid}
          title="Muistuttajien tiedotus Suomi.fi -palvelulla"
          instructionText="Tällä listalla oleville henkilöille lähetetään automaattisesti ilmoitus hyväksymispäätöksen kuulutuksesta Suomi.fi-palvelun kautta. Muistuttajista viedään vastaanottajalista automaattisesti asianhallintaan, kun kuulutus hyväksytään julkaistavaksi."
          filterText="Suodata muistuttajia"
          showLessText="Näytä vähemmän muistuttajia"
          showMoreText="Näytä enemmän muistuttajia"
          columns={columnsSuomifi}
          getTiedotettavatCallback={getMuistuttajatCallback}
          muutTiedotettavat={false}
          excelDownloadHref={`/api/projekti/${projekti.oid}/excel?kiinteisto=false&suomifi=true`}
        />
        <TiedotettavaHaitari
          oid={projekti.oid}
          title={
            <>
              Muistuttajien tiedotus muilla tavoin
              {!!projektinTiedottaminen?.muutMuistuttajaMaara && (
                <span className="ml-2">
                  <FontAwesomeIcon icon="exclamation-circle" />
                </span>
              )}
            </>
          }
          instructionText="Muistutus suunnitelmaan on mahdollista jättää myös kirjaamon sähköpostiin, joten on mahdollista, etteivät kaikki muistuttajat ole tunnistautuneet. Voit listata alle nämä muistuttajat ja tiedottaa heitä hyväksymispäätöksestä järjestelmän ulkopuolella. Muistuttaja siirtyy Suomi.fi-palvelun kautta tiedotettaviin, jos hänelle lisätään osoitetiedot. Muistuttajista viedään vastaanottajalista automaattisesti asianhallintaan, kun kuulutus hyväksytään julkaistavaksi."
          filterText="Suodata muistuttajia"
          showLessText="Näytä vähemmän muistuttajia"
          showMoreText="Näytä enemmän muistuttajia"
          columns={columnsMuut}
          getTiedotettavatCallback={getMuistuttajatCallback}
          muutTiedotettavat={true}
          excelDownloadHref={`/api/projekti/${projekti.oid}/excel?kiinteisto=false&suomifi=false`}
        />
        <ButtonLink primary className="ml-auto" href={`/yllapito/projekti/${projekti.oid}/tiedottaminen/muistuttajat/muokkaa`}>
          Muokkaa
        </ButtonLink>
      </Section>
    </TiedottaminenPageLayout>
  );
};
