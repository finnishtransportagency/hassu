// Contains code generated or recommended by Amazon Q
import React, { useCallback, useState, FunctionComponent, useMemo } from "react";
import { Autocomplete, DialogActions, DialogContent, Stack, styled, TextField } from "@mui/material";
import Button from "@components/button/Button";
import Section from "@components/layout/Section2";
import { H3 } from "@components/Headings";
import { Muistuttaja, MuistuttajaInput, Muistuttajat, TallennaMuistuttajatMutationVariables } from "@services/api";
import {
  UseFormProps,
  useForm,
  SubmitHandler,
  FormProvider,
  useFieldArray,
  useFormContext,
  Controller,
  useController,
} from "react-hook-form";
import useLoadingSpinner from "src/hooks/useLoadingSpinner";
import useApi from "src/hooks/useApi";
import { ColumnDef, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { RectangleButton } from "@components/button/RectangleButton";
import { TextFieldWithController } from "@components/form/TextFieldWithController";
import { ButtonFlatWithIcon } from "@components/button/ButtonFlat";
import HassuTable from "@components/table/HassuTable";
import useSnackbars from "src/hooks/useSnackbars";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import log from "loglevel";
import { getLocalizedCountryName } from "common/getLocalizedCountryName";
import lookup from "country-code-lookup";
import { GrayBackgroundText } from "@components/projekti/GrayBackgroundText";
import { ProjektiLisatiedolla } from "common/ProjektiValidationContext";
import { useRouter } from "next/router";
import useLeaveConfirm from "src/hooks/useLeaveConfirm";
import HassuDialog from "@components/HassuDialog";

type MuistuttajaRow = Omit<MuistuttajaInput, "maakoodi"> & {
  toBeDeleted: boolean;
  maakoodi: string | null;
  maa: string | null | undefined;
  userCreated?: boolean | null;
};

type MuistuttajatFormFields = {
  oid: string;
  suomifiMuistuttajat: MuistuttajaRow[];
  muutMuistuttajat: MuistuttajaRow[];
};

const PAGE_SIZE = 25;

const mapOmistajaToMuistuttajaRow =
  (...fieldsToSetDefaultsTo: (keyof MuistuttajaInput)[]) =>
  ({
    id,
    nimi,
    paikkakunta,
    jakeluosoite,
    postinumero,
    maa,
    maakoodi,
    sahkoposti,
    tiedotustapa,
    userCreated,
  }: Muistuttaja): MuistuttajaRow => {
    const omistajaRow: MuistuttajaRow = {
      id,
      nimi,
      sahkoposti,
      postinumero,
      jakeluosoite,
      maakoodi: maakoodi ?? null,
      paikkakunta,
      tiedotustapa,
      toBeDeleted: false,
      maa,
      userCreated,
    };
    fieldsToSetDefaultsTo.forEach((key) => {
      omistajaRow[key] = omistajaRow[key] ?? "";
    });
    return omistajaRow;
  };

type PoistettavaMuistuttaja = Omit<MuistuttajaRow, "id"> & { id: string };

const mapFormDataForApi: (data: MuistuttajatFormFields) => TallennaMuistuttajatMutationVariables = (data) => {
  const poistettavatMuistuttajat = [...data.muutMuistuttajat, ...data.suomifiMuistuttajat]
    .filter((omistaja): omistaja is PoistettavaMuistuttaja => !!omistaja.toBeDeleted && !!omistaja.id)
    .map(({ id }) => id);
  const muutMuistuttajat = [
    ...data.muutMuistuttajat.filter((omistaja) => !omistaja.toBeDeleted),
    ...data.suomifiMuistuttajat.filter((omistaja) => !omistaja.toBeDeleted && omistaja.userCreated),
  ].map<MuistuttajaInput>(({ id, maakoodi, nimi, paikkakunta, postinumero, sahkoposti, jakeluosoite, tiedotustapa }) => ({
    id,
    sahkoposti,
    jakeluosoite,
    tiedotustapa,
    nimi,
    paikkakunta,
    postinumero,
    maakoodi,
  }));
  const variables: TallennaMuistuttajatMutationVariables = {
    oid: data.oid,
    muutMuistuttajat,
    poistettavatMuistuttajat,
  };

  return variables;
};

const getFormOptions: (defaultValues: MuistuttajatFormFields) => UseFormProps<MuistuttajatFormFields> = (defaultValues) => ({
  mode: "onChange",
  reValidateMode: "onChange",
  defaultValues,
  shouldUnregister: false,
});

const getSuomifiDefaultColumnMeta = () => ({
  widthFractions: 4,
  minWidth: 200,
});

const getDefaultColumnMeta = () => ({
  widthFractions: 3,
  minWidth: 140,
});

const createPoistaColumn = (
  fieldArrayName: "suomifiMuistuttajat" | "muutMuistuttajat" | "lisatytMuistuttajat"
): ColumnDef<MuistuttajaRow, unknown> => ({
  header: "Poista",
  id: "actions",
  meta: {
    widthFractions: 2,
    minWidth: 120,
  },
  cell: (context) => (
    <PoistaCell>
      <Controller
        name={`${fieldArrayName}.${context.row.index}.toBeDeleted`}
        shouldUnregister={false}
        render={({ field: { value, onChange, ...field } }) => (
          <StyledIconButton
            className={value ? "rectangle" : "icon"}
            type="button"
            onClick={() => {
              onChange(!value);
            }}
            {...field}
          >
            {value ? "Kumoa poisto" : <FontAwesomeIcon icon="trash" size="lg" />}
          </StyledIconButton>
        )}
      />
    </PoistaCell>
  ),
});

const StyledIconButton = styled("button")(({ theme }) => ({
  "&.rectangle": {
    "button&": {
      backgroundColor: "#0064AF",
      color: "#FFFFFF",
      fontWeight: 700,
      padding: "4px 12px",
      overflowWrap: "anywhere",
      hyphens: "auto",
    },
  },
  "&.icon": {
    height: theme.spacing(11),
    width: theme.spacing(11),
    padding: "1px",
    borderRadius: "50%",
    color: "#0064af",
    "&:not(:disabled)": {
      "&:hover": {
        backgroundColor: "rgba(0,0,0,.1)",
      },
      "&:active": {
        backgroundColor: "rgba(0,0,0,.05)",
      },
    },
    "&:disabled": {
      opacity: 0.5,
      cursor: "default",
    },
  },
}));

const PoistaCell = styled("span")({ minHeight: "44px", display: "flex", alignItems: "center" });

const suomifiColumns: ColumnDef<MuistuttajaRow>[] = [
  {
    header: "Muistuttajan nimi",
    id: "muistuttajan_nimi",
    meta: { minWidth: 200, widthFractions: 5 },
    cell: (context) =>
      context.row.original.userCreated ? (
        <TextFieldWithController<MuistuttajatFormFields>
          autoComplete="off"
          fullWidth
          controllerProps={{ name: `suomifiMuistuttajat.${context.row.index}.nimi` }}
        />
      ) : (
        <>{context.row.original.nimi || "-"}</>
      ),
  },
  {
    header: "Postiosoite",
    id: "postiosoite",
    meta: getSuomifiDefaultColumnMeta(),
    cell: (context) =>
      context.row.original.userCreated ? (
        <TextFieldWithController<MuistuttajatFormFields>
          autoComplete="off"
          fullWidth
          controllerProps={{ name: `suomifiMuistuttajat.${context.row.index}.jakeluosoite` }}
        />
      ) : (
        <>{context.row.original.jakeluosoite || "-"}</>
      ),
  },
  {
    header: "Postinumero",
    id: "postinumero",
    meta: getSuomifiDefaultColumnMeta(),
    cell: (context) =>
      context.row.original.userCreated ? (
        <TextFieldWithController<MuistuttajatFormFields>
          autoComplete="off"
          fullWidth
          controllerProps={{ name: `suomifiMuistuttajat.${context.row.index}.postinumero` }}
        />
      ) : (
        <>{context.row.original.postinumero || "-"}</>
      ),
  },
  {
    header: "Postitoimipaikka",
    id: "postitoimipaikka",
    meta: getSuomifiDefaultColumnMeta(),
    cell: (context) =>
      context.row.original.userCreated ? (
        <TextFieldWithController<MuistuttajatFormFields>
          autoComplete="off"
          fullWidth
          controllerProps={{ name: `suomifiMuistuttajat.${context.row.index}.paikkakunta` }}
        />
      ) : (
        <>{context.row.original.paikkakunta || "-"}</>
      ),
  },
  {
    header: "Maa",
    id: "maakoodi",
    meta: getSuomifiDefaultColumnMeta(),
    cell: (context) =>
      context.row.original.userCreated ? (
        <Maa fieldArrayName="suomifiMuistuttajat" index={context.row.index} />
      ) : (
        <>{getLocalizedCountryName("fi", context.row.original.maakoodi ?? "FI")}</>
      ),
  },
  {
    header: "Poista",
    id: "actions",
    meta: { widthFractions: 2, minWidth: 120 },
    cell: (context) =>
      context.row.original.userCreated ? (
        <PoistaCell>
          <Controller
            name={`suomifiMuistuttajat.${context.row.index}.toBeDeleted`}
            shouldUnregister={false}
            render={({ field: { value, onChange, ...field } }) => (
              <StyledIconButton className={value ? "rectangle" : "icon"} type="button" onClick={() => onChange(!value)} {...field}>
                {value ? "Kumoa poisto" : <FontAwesomeIcon icon="trash" size="lg" />}
              </StyledIconButton>
            )}
          />
        </PoistaCell>
      ) : null,
  },
];

const muutColumns: ColumnDef<MuistuttajaRow>[] = [
  {
    header: "Muistuttajan nimi",
    id: "muistuttajan_nimi",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.nimi` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  {
    header: "Postiosoite",
    id: "postiosoite",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.jakeluosoite` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  {
    header: "Postinumero",
    id: "postinumero",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.postinumero` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  {
    header: "Postitoimipaikka",
    id: "postitoimipaikka",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.paikkakunta` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  {
    header: "Maa",
    id: "maakoodi",
    meta: getDefaultColumnMeta(),
    cell: (context) => <Maa fieldArrayName="muutMuistuttajat" index={context.row.index} />,
  },
  {
    header: "Sähköposti",
    id: "sahkoposti",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.sahkoposti` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  {
    header: "Tiedotustapa",
    id: "tiedotustapa",
    meta: getDefaultColumnMeta(),
    cell: (context) => (
      <TextFieldWithController<MuistuttajatFormFields>
        autoComplete="off"
        fullWidth
        controllerProps={{ name: `muutMuistuttajat.${context.row.index}.tiedotustapa` }}
        sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
      />
    ),
  },
  createPoistaColumn("muutMuistuttajat"),
];

const countryCodesSorted = lookup.countries
  .map((country) => country.iso2)
  .sort((codeA, codeB) => {
    const nameA = getLocalizedCountryName("fi", codeA);
    const nameB = getLocalizedCountryName("fi", codeB);
    return nameA.localeCompare(nameB);
  });

const Maa = ({ fieldArrayName, index }: { fieldArrayName: "suomifiMuistuttajat" | "muutMuistuttajat"; index: number }) => {
  const { control } = useFormContext<MuistuttajatFormFields>();

  const {
    field: { ref, onChange, onBlur, name, value },
  } = useController({ name: `${fieldArrayName}.${index}.maakoodi`, control });

  const [inputValue, setInputValue] = React.useState("");

  return (
    <Autocomplete
      options={countryCodesSorted}
      renderInput={({ inputProps = {}, ...params }) => (
        <TextField
          {...params}
          sx={{ "& .MuiInputBase-root": { minWidth: "120px" } }}
          name={name}
          inputProps={{ ref, ...inputProps }}
          required
        />
      )}
      getOptionLabel={(code) => getLocalizedCountryName("fi", code)}
      value={value}
      disablePortal={false}
      inputValue={inputValue}
      renderOption={(props, code) => {
        return (
          <li {...props} key={code}>
            {getLocalizedCountryName("fi", code)}
          </li>
        );
      }}
      onInputChange={(_event, newInputValue) => {
        setInputValue(newInputValue);
      }}
      onChange={(_event, newValue) => {
        onChange(newValue);
      }}
      onBlur={onBlur}
    />
  );
};

export type InitialSearchResponses = {
  suomifi: Muistuttajat;
  muut: Muistuttajat;
};

export const FormContents: FunctionComponent<{
  projekti: ProjektiLisatiedolla;
  initialSearchResponses: InitialSearchResponses;
}> = ({ projekti, initialSearchResponses }) => {
  const useFormReturn = useForm<MuistuttajatFormFields>(
    getFormOptions({
      oid: projekti.oid,
      suomifiMuistuttajat: initialSearchResponses.suomifi.muistuttajat.map(mapOmistajaToMuistuttajaRow()),
      muutMuistuttajat: initialSearchResponses.muut.muistuttajat.map(
        mapOmistajaToMuistuttajaRow("nimi", "jakeluosoite", "postinumero", "paikkakunta", "sahkoposti", "tiedotustapa")
      ),
    })
  );

  const {
    handleSubmit,
    formState: { isDirty, isSubmitting },
  } = useFormReturn;
  useLeaveConfirm(!isSubmitting && isDirty);
  const { withLoadingSpinner } = useLoadingSpinner();

  const api = useApi();
  const { showErrorMessage, showSuccessMessage } = useSnackbars();
  const router = useRouter();
  const [resetKey, setResetKey] = useState(0);
  const [suomifiHakutulosMaara, setSuomifiHakutulosMaara] = useState(initialSearchResponses.suomifi.hakutulosMaara);
  const [vahvistusInfo, setVahvistusInfo] = useState<{ ylempaan: number; poistettavat: number } | null>(null);
  const [pendingSubmitData, setPendingSubmitData] = useState<MuistuttajatFormFields | null>(null);

  const doSave = useCallback(
    async (data: MuistuttajatFormFields) => {
      let apiData: TallennaMuistuttajatMutationVariables | undefined = undefined;
      try {
        apiData = mapFormDataForApi(data);
      } catch (error) {
        log.error("Virhe muistuttajatietojen muuttamisessa tallennettavaan muotoon \n", error, data);
        showErrorMessage("Lomakkeen tietoja ei pystytty muuttamaan tallennettavaan muotoon");
        return;
      }
      try {
        await api.tallennaMuistuttajat(apiData);
        // Refetch data from backend to get updated list assignments
        const suomifi = await api.haeMuistuttajat(projekti.oid, false, undefined, 0, PAGE_SIZE);
        const muut = await api.haeMuistuttajat(projekti.oid, true, undefined, 0, PAGE_SIZE);
        useFormReturn.reset({
          oid: data.oid,
          suomifiMuistuttajat: suomifi.muistuttajat.map(mapOmistajaToMuistuttajaRow()),
          muutMuistuttajat: muut.muistuttajat.map(
            mapOmistajaToMuistuttajaRow("nimi", "jakeluosoite", "postinumero", "paikkakunta", "sahkoposti", "tiedotustapa")
          ),
        });
        setSuomifiHakutulosMaara(suomifi.hakutulosMaara);
        setResetKey((k) => k + 1);
        showSuccessMessage("Muistuttajatiedot tallennettu");
      } catch (error) {
        log.error("Virhe muistuttajatietojen tallennuksessa: \n", error, apiData);
      }
    },
    [api, projekti.oid, showErrorMessage, showSuccessMessage, useFormReturn]
  );

  const onSubmit = useCallback<SubmitHandler<MuistuttajatFormFields>>(
    (data) => {
      const siirtyvatYlempaan = data.muutMuistuttajat.filter(
        (m) => !m.toBeDeleted && m.jakeluosoite && m.postinumero && m.paikkakunta
      ).length;
      const poistettavat = [...data.muutMuistuttajat, ...data.suomifiMuistuttajat].filter((m) => m.toBeDeleted).length;

      if (siirtyvatYlempaan > 0 || poistettavat > 0) {
        setVahvistusInfo({ ylempaan: siirtyvatYlempaan, poistettavat });
        setPendingSubmitData(data);
      } else {
        withLoadingSpinner(doSave(data));
      }
    },
    [doSave, withLoadingSpinner]
  );

  const confirmAndSave = useCallback(() => {
    setVahvistusInfo(null);
    if (pendingSubmitData) {
      withLoadingSpinner(doSave(pendingSubmitData));
      setPendingSubmitData(null);
    }
  }, [doSave, pendingSubmitData, withLoadingSpinner]);

  const resetAndClose = useCallback(async () => {
    await router.push({ pathname: "/yllapito/projekti/[oid]/tiedottaminen/muistuttajat", query: { oid: projekti.oid } });
  }, [router, projekti.oid]);

  return (
    <FormProvider {...useFormReturn}>
      <DialogForm>
        <DialogContent>
          <Section noDivider>
            <H3>Muistuttajien tiedotus Suomi.fi -palvelulla</H3>
            <p>
              Tällä listalla oleville henkilöille lähetetään automaattisesti ilmoitus hyväksymispäätöksen kuulutuksesta Suomi.fi-palvelun
              kautta. Muistuttajista viedään vastaanottajalista automaattisesti asianhallintaan, kun kuulutus hyväksytään julkaistavaksi.
            </p>
            {suomifiHakutulosMaara ? (
              <SuomifiTaulukko
                key={`suomifi-${resetKey}`}
                oid={projekti.oid}
                initialHakutulosMaara={suomifiHakutulosMaara}
              />
            ) : (
              <GrayBackgroundText>
                <p>Suunnitelmaan ei ole lähetetty muistutuksia tunnistautuneena.</p>
              </GrayBackgroundText>
            )}
          </Section>
          <Section>
            <H3>Muistuttajien tiedotus muilla tavoin</H3>
            <p>
              Muistutus suunnitelmaan on mahdollista jättää myös kirjaamon sähköpostiin, joten on mahdollista, etteivät kaikki muistuttajat
              ole tunnistautuneet. Voit listata alle nämä muistuttajat ja tiedottaa heitä hyväksymispäätöksestä järjestelmän ulkopuolella.
              Muistuttaja siirtyy Suomi.fi-palvelun kautta tiedotettaviin, jos hänelle lisätään osoitetiedot. Muistuttajista viedään
              vastaanottajalista automaattisesti asianhallintaan, kun kuulutus hyväksytään julkaistavaksi.
            </p>
            <MuutTaulukko />
          </Section>
          <Section noDivider>
            <Stack direction="row" justifyContent="end">
              <Button type="button" onClick={resetAndClose}>
                Palaa listaukseen
              </Button>
              <Button type="button" onClick={handleSubmit(onSubmit)} primary>
                Tallenna
              </Button>
            </Stack>
          </Section>
        </DialogContent>
      </DialogForm>
      <HassuDialog
        open={vahvistusInfo !== null}
        title="Muistuttajatietojen tallentaminen"
        onClose={() => {
          setVahvistusInfo(null);
          setPendingSubmitData(null);
        }}
      >
        <DialogContent>
          {vahvistusInfo?.poistettavat ? (
            <p>{`Olet poistamassa ${vahvistusInfo.poistettavat} muistuttaja${vahvistusInfo.poistettavat === 1 ? "n" : "a"}.`}</p>
          ) : null}
          {vahvistusInfo?.ylempaan ? (
            <p>{`${vahvistusInfo.ylempaan} muistuttaja${
              vahvistusInfo.ylempaan === 1 ? "" : "a"
            } siirtyy Suomi.fi:n kautta tiedotettavaksi.`}</p>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={confirmAndSave} primary>
            Jatka
          </Button>
          <Button
            type="button"
            onClick={() => {
              setVahvistusInfo(null);
              setPendingSubmitData(null);
            }}
          >
            Peruuta
          </Button>
        </DialogActions>
      </HassuDialog>
    </FormProvider>
  );
};

const SuomifiTaulukko = ({ oid, initialHakutulosMaara }: { oid: string; initialHakutulosMaara: number }) => {
  const {
    control,
    reset,
    formState: { isDirty },
  } = useFormContext<MuistuttajatFormFields>();
  const [hakutulosMaara, setHakutulosMaara] = useState<number>(initialHakutulosMaara);
  const [sliceAt, setSliceAt] = useState(PAGE_SIZE);
  const { append, fields } = useFieldArray({ control, name: "suomifiMuistuttajat", keyName: "fieldId" });
  const slicedFields = useMemo(() => fields.slice(0, sliceAt), [fields, sliceAt]);

  const api = useApi();
  const { withLoadingSpinner } = useLoadingSpinner();

  const updateSuomiMuistuttajat = useCallback<(from: number, size: number) => void>(
    (from, size) => {
      withLoadingSpinner(
        (async () => {
          try {
            const response = await api.haeMuistuttajat(oid, false, undefined, from, size);
            setHakutulosMaara(response.hakutulosMaara);
            const muistuttaja = response.muistuttajat;
            const toBeAdded = muistuttaja
              .filter((omistaja) => !fields.some(({ id }) => id === omistaja.id))
              .map(mapOmistajaToMuistuttajaRow());
            setSliceAt(Math.ceil((from + size) / PAGE_SIZE) * PAGE_SIZE);
            append(toBeAdded);
            if (!isDirty) {
              reset(undefined, { keepValues: true });
            }
          } catch {}
        })()
      );
    },
    [api, append, fields, oid, withLoadingSpinner, isDirty, reset]
  );

  const showLess = useCallback(() => {
    setSliceAt((old) => old - PAGE_SIZE);
  }, []);

  const getNextPage = useCallback(() => {
    updateSuomiMuistuttajat(slicedFields.length, PAGE_SIZE);
  }, [slicedFields.length, updateSuomiMuistuttajat]);

  const toggleShowHideAll = useCallback(() => {
    if (slicedFields.length < (hakutulosMaara ?? 0)) {
      updateSuomiMuistuttajat(slicedFields.length, (hakutulosMaara ?? 0) - slicedFields.length);
    } else {
      setSliceAt(PAGE_SIZE);
    }
  }, [hakutulosMaara, slicedFields.length, updateSuomiMuistuttajat]);

  const table = useReactTable({
    columns: suomifiColumns,
    getCoreRowModel: getCoreRowModel(),
    data: slicedFields,
    enableSorting: false,
    defaultColumn: { cell: (cell) => cell.getValue() || "-" },
    state: { pagination: undefined },
  });

  return (
    <>
      <HassuTable table={table} />
      <Stack alignItems="center">
        {slicedFields.length > PAGE_SIZE && (
          <RectangleButton type="button" onClick={showLess}>
            Näytä vähemmän muistuttajia
          </RectangleButton>
        )}
        {hakutulosMaara > slicedFields.length && (
          <RectangleButton type="button" onClick={getNextPage}>
            Näytä enemmän muistuttajia
          </RectangleButton>
        )}
        {hakutulosMaara > PAGE_SIZE && (
          <ButtonFlatWithIcon
            type="button"
            icon={hakutulosMaara <= slicedFields.length ? "chevron-up" : "chevron-down"}
            onClick={toggleShowHideAll}
          >
            {hakutulosMaara <= slicedFields.length ? "Piilota kaikki" : "Näytä kaikki"}
          </ButtonFlatWithIcon>
        )}
      </Stack>
    </>
  );
};

const MuutTaulukko = () => {
  const { control } = useFormContext<MuistuttajatFormFields>();
  const { append, fields } = useFieldArray({ control, name: "muutMuistuttajat", keyName: "fieldId" });

  const table = useReactTable({
    columns: muutColumns,
    getCoreRowModel: getCoreRowModel(),
    data: fields,
    enableSorting: false,
    defaultColumn: { cell: (cell) => cell.getValue() || "-" },
    state: { pagination: undefined },
  });

  return (
    <>
      {!!fields.length ? (
        <HassuTable table={table} />
      ) : (
        <GrayBackgroundText>
          <p>Suunnitelmaan ei ole lähetetty muistutuksia muilla tavoin.</p>
        </GrayBackgroundText>
      )}
      <Button
        type="button"
        onClick={() => {
          append({
            nimi: "",
            maa: null,
            jakeluosoite: "",
            sahkoposti: "",
            tiedotustapa: "",
            postinumero: "",
            paikkakunta: "",
            maakoodi: null,
            toBeDeleted: false,
            userCreated: true,
          });
        }}
      >
        Lisää uusi rivi
      </Button>
    </>
  );
};

const DialogForm = styled("form")({ display: "contents" });
