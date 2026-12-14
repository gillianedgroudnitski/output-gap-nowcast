function export_info_decomp(siteDir, y_mf, y_ragged, NC, BVAR_obj, VAR_parameters, p, target_var, yearlab, yearlab_nc, exoVarNames, domVarNames, qVarNames, sectorOf)
% Information decomposition of the output gap by sector (Morley and Wong,
% 2020), for the history and the nowcast quarter(s), written for the dashboard.
%
% History: Info_decom.cycle from BN_state_space_exo (contribution of each
% column's forecast errors). Nowcast quarter: the model's filled-in quarter is
% appended; its own-quarter term is attributed to the RELEASED columns through
% the news they carry (u = SIGMA(:,o)/SIGMA(o,o) * u_o), so an unreleased
% series gets no credit for the quarter it has not reported yet.
%
% Writes data/info_decomp.csv (sector contributions, % of trend GDP) and
% data/info_decomp_vars.csv (by variable).

    [T, N] = size(y_mf);
    R = size(y_ragged, 1);
    mu = BVAR_obj.mean_vector(:)';
    A = VAR_parameters.A;  S = VAR_parameters.SIGMA;
    yext = [y_mf; NC.y_filled];
    [cyc, Info] = BN_state_space_exo(yext, mu, p, VAR_parameters, target_var, 'Decomposition');
    C = Info.cycle;                                   % (T+R) x N, log x 100 units

    % own-quarter weights w (count = 0 term)
    F = [A'; eye(N*(p-1)) zeros(N*(p-1), N)];
    phi = -F*((eye(N*p) - F) \ eye(N*p));
    w = phi(target_var, 1:N);                         % selector*bigeye_sec*phi*bigeye_sec'
    yd = yext - mu;
    for r = 1:R
        t = T + r;
        x = reshape(flipud(yd(t-p:t-1, :))', 1, []);
        u = yd(t, :) - x*A;                           % imputed forecast error of the quarter
        o = ~isnan(y_ragged(r, :));
        C(t, :) = C(t, :) - w .* u;                   % remove own-quarter term by column
        if any(o)
            K = S(:, o) / S(o, o);                    % N x n_o
            uo = yd(t, o) - x*A(:, o);
            C(t, o) = C(t, o) + (w*K) .* uo;          % credit it to the released columns
        end
    end
    tot = sum(C, 2);
    chk = max(abs(tot - cyc));
    fprintf('Info decomposition: max |sum of contributions - BN cycle| = %.2e\n', chk);
    pts = percdev(tot);
    scale = ones(size(tot)); nz = abs(tot) > 1e-10; scale(nz) = pts(nz) ./ tot(nz);
    Cp = C .* scale;                                  % contributions in % of trend, summing to the gap

    % column -> variable
    nX = numel(exoVarNames); nD = numel(domVarNames); nQ = numel(qVarNames);
    colVar = [repmat(1:nX, 1, 3), nX + (1:nQ), repmat(nX + nQ + (1:nD), 1, 3)];
    names = [exoVarNames(:)' qVarNames(:)' domVarNames(:)'];
    assert(numel(colVar) == N, 'column map does not match y_mf');
    V = zeros(T+R, numel(names));
    for j = 1:N, V(:, colVar(j)) = V(:, colVar(j)) + Cp(:, j); end
    secs = unique(sectorOf(:)', 'stable');
    Sx = zeros(T+R, numel(secs));
    for k = 1:numel(names)
        s = find(strcmp(secs, sectorOf{k}));
        Sx(:, s) = Sx(:, s) + V(:, k);
    end
    gapAll = [percdev(cyc(1:T)); NC.gap(:)];
    fprintf('nowcast gap %.4f, from decomposition %.4f\n', NC.gap(end), pts(end));

    tl = [yearlab(:); yearlab_nc(:)];
    kind = [repmat({'estimate'}, T, 1); repmat({'nowcast'}, R, 1)];
    writeTable(fullfile(siteDir, 'data', 'info_decomp.csv'), tl, kind, pts, secs, Sx);
    writeTable(fullfile(siteDir, 'data', 'info_decomp_vars.csv'), tl, kind, pts, names, V);
end

function writeTable(f, tl, kind, gap, cols, M)
    fid = fopen(f, 'w');
    fprintf(fid, 'quarter,t,kind,gap');
    for c = 1:numel(cols), fprintf(fid, ',%s', cols{c}); end
    fprintf(fid, '\n');
    for i = 1:numel(tl)
        qq = round(4*tl(i));
        fprintf(fid, '%dQ%d,%.2f,%s,%.4f', floor(qq/4), mod(qq,4)+1, tl(i), kind{i}, gap(i));
        fprintf(fid, ',%.4f', M(i, :));
        fprintf(fid, '\n');
    end
    fclose(fid);
end
