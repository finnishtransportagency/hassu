// Contains code generated or recommended by Amazon Q
import Button from "@components/button/Button";
import Textarea from "@components/form/Textarea";
import HassuDialog, { HassuDialogProps } from "@components/HassuDialog";
import ContentSpacer from "@components/layout/ContentSpacer";
import { Checkbox, DialogActions, DialogContent, FormControlLabel, FormGroup, styled, useMediaQuery, useTheme } from "@mui/material";
import useTranslation from "next-translate/useTranslation";
import React, { useCallback, useEffect, useState } from "react";
import { Controller, SubmitHandler, useForm } from "react-hook-form";
import { ResponsiveRating } from "./StyledRating";
import * as Yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import useSnackbars from "src/hooks/useSnackbars";
import useApi from "src/hooks/useApi";
import Trans from "next-translate/Trans";

interface PalauteFormData {
  arvosana: number;
  osaAlueet: string[];
  tarkempi: string;
}

export const palautelomakeSchema = Yup.object().shape({
  tarkempi: Yup.string().notRequired().max(2000),
  osaAlueet: Yup.array().of(Yup.string()),
  arvosana: Yup.number().required().positive().integer().min(1).max(5),
});

const defaultValues: PalauteFormData = {
  arvosana: 0,
  osaAlueet: [],
  tarkempi: "",
};

export default function AnnaPalvelustaPalautettaDialog(props: Omit<HassuDialogProps, "children">) {
  const { handleSubmit, register, control, watch, setValue, reset, trigger } = useForm<PalauteFormData>({
    resolver: yupResolver(palautelomakeSchema, { abortEarly: false, recursive: true }),
    defaultValues,
    mode: "onChange",
    reValidateMode: "onChange",
  });
  const { t } = useTranslation("tietoa-palvelusta/palautetta-palvelusta-dialog");
  const vaihtoehdot = t("mihin-osa-alueisiin-palautteesi-liittyy.vaihtoehdot", {}, { returnObjects: true }) as Record<string, string>;
  const osaAlueetEntries: [string, string][] = typeof vaihtoehdot === "object" && vaihtoehdot !== null ? Object.entries(vaihtoehdot) : [];
  const [mobilePage, setMobilePage] = useState(1);

  useEffect(() => {
    if (props.open) {
      setMobilePage(1);
    }
  }, [props.open, setMobilePage]);

  const { showInfoMessage } = useSnackbars();
  const api = useApi();

  const closeDialog = useCallback(() => {
    reset(defaultValues);
    props?.onClose?.({}, "escapeKeyDown");
  }, [props, reset]);

  const laheta: SubmitHandler<PalauteFormData> = useCallback(
    async (data) => {
      try {
        await api.annaPalvelustaPalautetta(data);
        showInfoMessage(t("kiitos"));
        closeDialog();
      } catch {
        // ApiProvider tulostaa virheilmoituksen käyttöliittymään
      }
    },
    [api, closeDialog, showInfoMessage, t]
  );

  const peruuta: React.MouseEventHandler<HTMLButtonElement> = useCallback(() => {
    closeDialog();
  }, [closeDialog]);

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const osaAlueetValue = watch("osaAlueet");

  const handleOsaAlueChange = useCallback(
    (label: string, checked: boolean) => {
      const current = osaAlueetValue ?? [];
      if (checked) {
        setValue("osaAlueet", [...current, label]);
      } else {
        setValue(
          "osaAlueet",
          current.filter((v) => v !== label)
        );
      }
    },
    [osaAlueetValue, setValue]
  );

  return (
    <HassuDialog scroll="paper" fullScreen={isMobile} title={t("otsikko")} {...props} onClose={closeDialog}>
      <form style={{ display: "contents" }}>
        <DialogContent style={isMobile ? { fontSize: "small" } : {}}>
          {isMobile && <p className="!mt-0 !mb-4 text-sm font-bold">{`${mobilePage}/3`}</p>}
          <ContentSpacer gap={isMobile ? 4 : 8}>
            {(!isMobile || (isMobile && mobilePage === 1)) && (
              <React.Fragment>
                <Trans i18nKey="tietoa-palvelusta/palautetta-palvelusta-dialog:kappale1" components={{ p: <p />, b: <b /> }} />
                <h5 className="vayla-small-title">{`1. ${t("kuinka-hyvin-sait-asiasi-hoidettua.otsikko")}`}</h5>
                <p className="!mt-3">{t("kuinka-hyvin-sait-asiasi-hoidettua.kappale1")}</p>
                <Controller
                  control={control}
                  name="arvosana"
                  render={({ field: { value, onChange }, fieldState: { error } }) => (
                    <div>
                      <ResponsiveRating value={value} onChange={onChange} />
                      {error && <p className="text-red">{t("anna-arvosana")}</p>}
                    </div>
                  )}
                />
              </React.Fragment>
            )}
            {(!isMobile || (isMobile && mobilePage === 2)) && (
              <React.Fragment>
                <h5 className="vayla-small-title">{`2. ${t("mihin-osa-alueisiin-palautteesi-liittyy.otsikko")}`}</h5>
                <p className="!mt-3">{t("mihin-osa-alueisiin-palautteesi-liittyy.kappale1")}</p>
                <FormGroup>
                  {osaAlueetEntries.map(([key, label]) => (
                    <FormControlLabel
                      key={key}
                      control={
                        <Checkbox
                          checked={osaAlueetValue?.includes(label) ?? false}
                          onChange={(e) => handleOsaAlueChange(label, e.target.checked)}
                        />
                      }
                      label={label}
                    />
                  ))}
                </FormGroup>
              </React.Fragment>
            )}
            {(!isMobile || (isMobile && mobilePage === 3)) && (
              <React.Fragment>
                <h5 className="vayla-small-title">{`3. ${t("kerro-tarkemmin.otsikko")}`}</h5>
                <p className="!mt-3">{t("kerro-tarkemmin.kappale1")}</p>
                <Textarea minRows={3} {...register("tarkempi")} />
                <p>{t("kerro-tarkemmin.kappale2")}</p>
              </React.Fragment>
            )}
          </ContentSpacer>
        </DialogContent>
        {isMobile ? (
          <DialogActions sx={{ flexDirection: "row !important", justifyContent: "space-between" }}>
            {mobilePage === 1 ? (
              <Button type="button" onClick={peruuta}>
                {t("peruuta")}
              </Button>
            ) : (
              <Button type="button" onClick={() => setMobilePage((p) => p - 1)}>
                {t("palaa")}
              </Button>
            )}
            {mobilePage < 3 ? (
              <Button
                type="button"
                primary
                onClick={async () => {
                  if (mobilePage === 1) {
                    const valid = await trigger("arvosana");
                    if (!valid) return;
                  }
                  setMobilePage((p) => p + 1);
                }}
              >
                {t("jatka")}
              </Button>
            ) : (
              <Button type="button" primary onClick={handleSubmit(laheta)}>
                {t("laheta")}
              </Button>
            )}
          </DialogActions>
        ) : (
          <DesktopDialogActions>
            <Button type="button" primary onClick={handleSubmit(laheta)}>
              {t("laheta")}
            </Button>
            <Button type="button" onClick={peruuta}>
              {t("peruuta")}
            </Button>
          </DesktopDialogActions>
        )}
      </form>
    </HassuDialog>
  );
}

const DesktopDialogActions = styled(DialogActions)(() => ({
  borderTop: "2px solid lightgrey",
  paddingTop: "1.5em",
  position: "relative",
  "::before": {
    borderTop: "2px solid lightgrey",
    position: "absolute",
    right: "-28px",
    top: "-2px",
    background: "#000",
    width: "28px",
    height: "2px",
    content: '""',
  },
  "::after": {
    borderTop: "2px solid lightgrey",
    position: "absolute",
    left: "-28px",
    top: "-2px",
    background: "#000",
    width: "28px",
    height: "2px",
    content: '""',
  },
}));
