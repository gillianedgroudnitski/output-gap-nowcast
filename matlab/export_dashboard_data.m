function export_dashboard_data(siteDir, yearlab, gap, NC, yearlab_nc, nCols, y_ragged, nExoM, nQ)
% EXPORT_DASHBOARD_DATA  Write the output gap and nowcast for the dashboard.
%
% Run at the end of RUN_MONTHLY.m, after the nowcast block:
%
%   export_dashboard_data('../output-gap-nowcast', yearlab, gap, NC, yearlab_nc, size(y_mf,2), y_mf_ragged, numel(exoVars), numel(qVars))
%
% The last three arguments are optional; with them the site shows how many
% monthly indicators are in for the nowcast quarter, month by month.
%
% siteDir is your local clone of the dashboard repository. Then commit and
% push the data/ folder; GitHub Pages updates within a minute or two.
%
% Writes (all under siteDir/data):
%   output_gap.csv       full history (kind = estimate) and the nowcast
%                        quarter(s) (kind = nowcast) with 16th-84th bands
%   nowcast_history.csv  one row per nowcast quarter per run, APPENDED, so the
%                        site can show how the nowcast moved as data arrived
%   meta.json            run date, sample end, recession dates

    if nargin < 6, nCols = NaN; end
    dataDir = fullfile(siteDir, 'data');
    if ~exist(dataDir, 'dir'), mkdir(dataDir); end
    runDate = datestr(now, 'yyyy-mm-dd');

    % ---------- output_gap.csv ---------------------------------------------
    fid = fopen(fullfile(dataDir, 'output_gap.csv'), 'w');
    fprintf(fid, 'quarter,t,gap,gap_lo,gap_hi,kind\n');
    for i = 1:numel(gap)
        fprintf(fid, '%s,%.2f,%.4f,,,estimate\n', qlabel(yearlab(i)), yearlab(i), gap(i));
    end
    for r = 1:numel(yearlab_nc)
        fprintf(fid, '%s,%.2f,%.4f,%.4f,%.4f,nowcast\n', qlabel(yearlab_nc(r)), yearlab_nc(r), ...
            NC.gap(r), NC.gap_bands(r,1), NC.gap_bands(r,3));
    end
    fclose(fid);

    % ---------- nowcast_history.csv (append) -------------------------------
    hFile = fullfile(dataDir, 'nowcast_history.csv');
    newFile = ~exist(hFile, 'file');
    fid = fopen(hFile, 'a');
    if newFile
        fprintf(fid, 'run_date,quarter,gap,gap_lo,gap_hi,growth,growth_lo,growth_hi,n_observed,n_columns\n');
    end
    for r = 1:numel(yearlab_nc)
        fprintf(fid, '%s,%s,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%d,%d\n', runDate, qlabel(yearlab_nc(r)), ...
            NC.gap(r), NC.gap_bands(r,1), NC.gap_bands(r,3), ...
            NC.growth(r), NC.growth_bands(r,1), NC.growth_bands(r,3), NC.n_observed(r), nCols);
    end
    fclose(fid);

    % ---------- meta.json --------------------------------------------------
    meta.preview    = false;
    meta.updated    = runDate;
    meta.sample_end = qlabel(yearlab(end));
    meta.recessions = [1990.5 1991+2/12; 2020 2020.5];   % as in NBERbc.m
    meta.note       = '';
    if nargin >= 9 && ~isempty(y_ragged)
        o  = ~isnan(y_ragged(1,:));
        nH = (numel(o) - nQ)/3;                       % monthly series in total
        nD = nH - nExoM;
        M  = [reshape(o(1:3*nExoM), nExoM, 3); reshape(o(3*nExoM+nQ+1:end), nD, 3)];
        qq = round(4*yearlab_nc(1));  m1 = 3*mod(qq,4) + 1;
        mn = {'Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'};
        meta.released = struct('quarter', qlabel(yearlab_nc(1)), 'n_indicators', nH, ...
            'indicators_any', sum(any(M,2)), 'months', {mn(m1:m1+2)}, 'by_month', sum(M,1), ...
            'n_quarterly', nQ, 'quarterly', sum(o(3*nExoM+(1:nQ))));
    end
    fid = fopen(fullfile(dataDir, 'meta.json'), 'w');
    fprintf(fid, '%s', jsonencode(meta));
    fclose(fid);

    fprintf('Dashboard data written to %s (%d quarters + %d nowcast)\n', dataDir, numel(gap), numel(yearlab_nc));
end

function s = qlabel(t)
% 1988.25 -> '1988Q2' (same convention as the main script)
    qq = round(4*t);
    s = sprintf('%dQ%d', floor(qq/4), mod(qq,4) + 1);
end
