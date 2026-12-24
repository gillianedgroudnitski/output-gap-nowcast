function export_smoothed_gap(siteDir, yearlab, gap, NC, yearlab_nc, y_mf, BVAR_obj, VAR_parameters, p, target_var)
% Two-sided smoothed output gap for the dashboard: a seven-term Henderson
% filter on the estimated gap (history and nowcast quarters together).
%
% The filter needs three later quarters. At the end of the sample these are
% the model's own forecasts of the gap, so the last three quarters are
% provisional and are revised as later quarters arrive. The first three
% quarters are left blank.
%
% Writes data/smoothed_gap.csv. Its gap column is the gap that was smoothed:
% the site shows the line only if it matches data/output_gap.csv.

    g  = [gap(:); NC.gap(:)];
    tl = [yearlab(:); yearlab_nc(:)];
    n  = numel(g);
    m  = 3;

    % Henderson weights, 2m+1 terms
    j = (-m:m)';  k = m + 2;
    w = 315*((k-1)^2-j.^2).*(k^2-j.^2).*((k+1)^2-j.^2).*(3*k^2-16-11*j.^2) ...
        / (8*k*(k^2-1)*(4*k^2-1)*(4*k^2-9)*(4*k^2-25));

    % model forecasts of the gap for the m quarters after the last one
    N   = size(y_mf, 2);
    F   = [VAR_parameters.A'; eye(N*(p-1)) zeros(N*(p-1), N)];
    phi = -F / (eye(N*p) - F);                        % BN cycle = phi * state
    yd  = [y_mf; NC.y_filled] - BVAR_obj.mean_vector(:)';
    x   = reshape(flipud(yd(end-p+1:end, :))', [], 1);
    chk = abs(percdev(phi(target_var, :)*x) - g(end));
    fprintf('Smoothed gap: last quarter from the state vs gap supplied, diff %.4f\n', chk);
    f = zeros(m, 1);
    for h = 1:m
        x = F*x;
        f(h) = percdev(phi(target_var, :)*x);
    end

    z = [g; f];
    s = nan(n, 1);
    for i = m+1:n
        s(i) = w' * z(i-m:i+m);
    end

    fid = fopen(fullfile(siteDir, 'data', 'smoothed_gap.csv'), 'w');
    fprintf(fid, 'quarter,t,gap,smoothed,status\n');
    for i = 1:n
        qq = round(4*tl(i));
        if isnan(s(i)), v = ''; else, v = sprintf('%.4f', s(i)); end
        if i > n - m, st = 'provisional'; else, st = 'final'; end
        fprintf(fid, '%dQ%d,%.2f,%.4f,%s,%s\n', floor(qq/4), mod(qq,4)+1, tl(i), g(i), v, st);
    end
    fclose(fid);
end
