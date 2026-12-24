# Australian Output Gap Nowcast

A static dashboard (GitHub Pages) of my nowcast of the Australian output gap, from a
block-exogenous mixed-frequency BVAR with a Beveridge-Nelson decomposition.

## Updating the numbers

1. Copy `matlab/export_dashboard_data.m` into the model folder (next to `RUN_MONTHLY.m`).
2. Add this line at the end of `RUN_MONTHLY.m`, after the nowcast block:

   ```matlab
   export_dashboard_data('PATH/TO/output-gap-nowcast', yearlab, gap, NC, yearlab_nc, size(y_mf,2), y_mf_ragged, numel(exoVars), numel(qVars))
   ```

   For the information decomposition chart, also add (after `VAR_parameters` and the nowcast):

   ```matlab
   exoNames = {'Brent oil price','Commodity prices','US job-loser rate'};
   domNames = {'Yield spread','Cash rate','ANZ-Indeed job ads','Consumer confidence','Unemployment rate','Employment','Hours worked','Part-time employment','Retail sales','Dwelling approvals','Non-residential approvals'};
   qNames   = {'US GDP','Trimmed mean inflation','Real GDP'};
   sectorOf = {'Foreign','Foreign','Foreign','Foreign','Inflation','GDP','Financial','Financial','Labour','Other macro','Labour','Labour','Labour','Labour','Other macro','Other macro','Other macro'};
   export_info_decomp('PATH/TO/output-gap-nowcast', y_mf, y_mf_ragged, NC, BVAR_obj, VAR_parameters, p, target_var, yearlab, yearlab_nc, exoNames, domNames, qNames, sectorOf)
   ```

   For the smoothed line, also add:

   ```matlab
   export_smoothed_gap('PATH/TO/output-gap-nowcast', yearlab, gap, NC, yearlab_nc, y_mf, BVAR_obj, VAR_parameters, p, target_var)
   ```

   `sectorOf` follows the order Brent, commodity prices, US job-loser rate, US GDP, trimmed mean, GDP, then the domestic monthly series in `domVars` order.

3. Run `RUN_MONTHLY.m` as usual, then commit and push the `data/` folder.
   The site updates within a couple of minutes.

The script rewrites `data/output_gap.csv` and `data/meta.json`, and appends one row per
nowcast quarter to `data/nowcast_history.csv`, so the site can show how the nowcast moved
through the quarter.

## The write-up

`data/commentary.json` holds the "About this update" text: `updated` (same date as `data/meta.json`),
`quarter` and `gap` (same as the last nowcast row of `data/output_gap.csv`), and `paragraphs`.
The section is hidden if any of these don't match, so write a new one after every model run.

## Files

- `index.html`, `assets/` – the site (no build step, no dependencies)
- `data/` – the numbers the site reads
- `matlab/export_dashboard_data.m` – writes `data/` from a model run
- `matlab/export_info_decomp.m` – writes `data/info_decomp*.csv` (information decomposition by sector and by indicator)
- `matlab/export_smoothed_gap.m` – writes `data/smoothed_gap.csv` (two-sided Henderson filter on the gap; the site hides the line if it doesn't match `output_gap.csv`)

Gilliane De Gorostiza-Roudnitski, School of Economics, University of Sydney
