import { Box, Stack, Typography } from "@mui/material";
import { Fragment } from "react";

import { MainstreamMeasure } from "../types";

// TEMP: how mainstream a radio came out, beside YouTube's plain radio for the same
// track, while the recommendations are being tuned. Remove once done.

const compact = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

const pct = (value?: number | null) =>
  value == null ? "–" : `${Math.round(value * 100)}%`;

const METRICS: {
  label: string;
  hint: string;
  value: (m: MainstreamMeasure) => string;
}[] = [
  {
    label: "Median plays",
    hint: "lower is less mainstream",
    value: (m) => (m.medianViews == null ? "–" : compact.format(m.medianViews)),
  },
  { label: "Hits", hint: "10M+ plays", value: (m) => pct(m.hits) },
  { label: "Deep cuts", hint: "under 100k plays", value: (m) => pct(m.deepCuts) },
  {
    label: "New artists",
    hint: "none you've liked or played",
    value: (m) => pct(m.newArtists),
  },
  {
    label: "Beyond YouTube",
    hint: "not in its radio",
    value: (m) => pct(m.notFromYoutube),
  },
];

export const MainstreamMeter = ({
  mainstream,
}: {
  mainstream: { radio: MainstreamMeasure; youtube: MainstreamMeasure };
}) => {
  return (
    <Box
      sx={{
        p: 2,
        borderRadius: 2,
        border: "1px dashed",
        borderColor: "divider",
        bgcolor: "rgba(255,255,255,0.03)",
      }}
    >
      <Typography fontSize={13} sx={{ opacity: 0.6, mb: 1.5 }}>
        Mainstream measure (temporary, for tuning)
      </Typography>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr auto auto",
          columnGap: 3,
          rowGap: 1,
          alignItems: "center",
        }}
      >
        <span />
        {["This radio", "YouTube's"].map((name) => (
          <Typography key={name} fontSize={12} fontWeight={500} textAlign="right">
            {name}
          </Typography>
        ))}
        {METRICS.map(({ label, hint, value }) => (
          <Fragment key={label}>
            <Stack>
              <Typography fontSize={13}>{label}</Typography>
              <Typography fontSize={11} sx={{ opacity: 0.5 }}>
                {hint}
              </Typography>
            </Stack>
            {[mainstream.radio, mainstream.youtube].map((measure, i) => (
              <Typography key={i} fontSize={16} fontWeight={500} textAlign="right">
                {value(measure)}
              </Typography>
            ))}
          </Fragment>
        ))}
      </Box>
      <Typography fontSize={11} sx={{ opacity: 0.5, mt: 1.5 }}>
        Play counts known for {mainstream.radio.withViews} of{" "}
        {mainstream.radio.tracks} tracks here, {mainstream.youtube.withViews} of{" "}
        {mainstream.youtube.tracks} on YouTube's
      </Typography>
    </Box>
  );
};
