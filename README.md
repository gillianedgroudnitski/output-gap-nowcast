# Australian Output Gap Nowcast

A static dashboard (GitHub Pages) of my nowcast of the Australian output gap, from a
block-exogenous mixed-frequency BVAR with a Beveridge-Nelson decomposition.

## Updating the numbers

1. Copy `matlab/export_dashboard_data.m` into the model folder (next to `RUN_MONTHLY.m`).
2. Add this line at the end of `RUN_MONTHLY.m`, after the nowcast block:

   ```matlab
   export_dashboard_data('PATH/TO/output-gap-nowcast', yearlab, gap, NC, yearlab_nc, size(y_mf,2))
   ```

3. Run `RUN_MONTHLY.m` as usual, then commit and push the `data/` folder.
   The site updates within a couple of minutes.

The script rewrites `data/output_gap.csv` and `data/meta.json`, and appends one row per
nowcast quarter to `data/nowcast_history.csv`, so the site can show how the nowcast moved
through the quarter.

## Files

- `index.html`, `assets/` – the site (no build step, no dependencies)
- `data/` – the numbers the site reads
- `matlab/export_dashboard_data.m` – writes `data/` from a model run

Gilliane De Gorostiza-Roudnitski, School of Economics, University of Sydney
