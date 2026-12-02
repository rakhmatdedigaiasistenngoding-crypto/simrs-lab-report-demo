/**
 * Engine Dekripsi & Analitik Client-Side Demo Uji Laporan Lab RSJD Lampung
 * Berjalan 100% statis di browser tanpa PHP/MySQL backend.
 */
(function (global) {
    'use strict';

    var HARI_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    var BULAN_NAMES = [
        '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    var BULAN_SHORT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    function b64ToBytes(b64) {
        var bin = atob(b64);
        var len = bin.length;
        var out = new Uint8Array(len);
        for (var i = 0; i < len; i++) {
            out[i] = bin.charCodeAt(i);
        }
        return out;
    }

    function gunzipBytes(u8) {
        if (typeof global.DecompressionStream === 'function') {
            var ds = new global.DecompressionStream('gzip');
            var stream = new Blob([u8]).stream().pipeThrough(ds);
            return new Response(stream).arrayBuffer().then(function (buf) {
                return new TextDecoder('utf-8').decode(buf);
            });
        }
        if (global.pako && typeof global.pako.ungzip === 'function') {
            return Promise.resolve(global.pako.ungzip(u8, { to: 'string' }));
        }
        return Promise.reject(new Error('Browser tidak mendukung dekompresi GZIP.'));
    }

    function decryptDemoDataset(pin) {
        if (!global.crypto || !global.crypto.subtle) {
            return Promise.reject(new Error('Web Crypto API tidak tersedia (pastikan membuka lewat HTTPS atau localhost).'));
        }
        var normPin = String(pin || '').trim().toUpperCase();
        var url = 'data/lab_demo.enc?v=' + Date.now();
        return fetch(url, { cache: 'no-store' })
            .then(function (resp) {
                if (!resp.ok) throw new Error('Gagal mengunduh dataset terenkripsi (HTTP ' + resp.status + ').');
                return resp.json();
            })
            .then(function (env) {
                var enc = new TextEncoder();
                var saltBytes = b64ToBytes(env.salt);
                var ivBytes = b64ToBytes(env.iv);
                var ctBytes = b64ToBytes(env.ct);
                var iterations = Number(env.iter || 150000);

                return global.crypto.subtle.importKey(
                    'raw',
                    enc.encode(normPin),
                    { name: 'PBKDF2' },
                    false,
                    ['deriveKey']
                ).then(function (baseKey) {
                    return global.crypto.subtle.deriveKey(
                        { name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' },
                        baseKey,
                        { name: 'AES-GCM', length: 256 },
                        false,
                        ['decrypt']
                    );
                }).then(function (aesKey) {
                    return global.crypto.subtle.decrypt(
                        { name: 'AES-GCM', iv: ivBytes },
                        aesKey,
                        ctBytes
                    );
                });
            })
            .then(function (plainBuf) {
                return gunzipBytes(new Uint8Array(plainBuf));
            })
            .then(function (jsonStr) {
                return JSON.parse(jsonStr);
            });
    }

    function escHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pad2(n) {
        return (n < 10 ? '0' : '') + n;
    }

    function parseYmdLocal(ymd) {
        var parts = String(ymd || '').split('-');
        if (parts.length !== 3) return null;
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }

    function formatYmd(dt) {
        return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
    }

    function formatDmy(ymd) {
        var p = String(ymd || '').split('-');
        return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : ymd;
    }

    function daysInMonth(year, month1to12) {
        return new Date(year, month1to12, 0).getDate();
    }

    function detectSpesimenNama(nama) {
        var s = String(nama || '').toLowerCase();
        if (s.indexOf('urin') !== -1 || s.indexOf('narkoba') !== -1 || s.indexOf('napza') !== -1 || s.indexOf('plano') !== -1 || s.indexOf('kehamilan') !== -1 || s.indexOf('pp test') !== -1) {
            return 'Urin';
        }
        if (s.indexOf('sputum') !== -1 || s.indexOf('bta') !== -1 || s.indexOf('tcm') !== -1 || s.indexOf('dahak') !== -1) {
            return 'Sputum';
        }
        if (s.indexOf('feses') !== -1 || s.indexOf('tinja') !== -1) {
            return 'Feses';
        }
        if (s.indexOf('swab') !== -1 || s.indexOf('pcr') !== -1) {
            return 'Swab';
        }
        return 'Darah';
    }

    function resolvePeriodRange(mode, tanggal, tglAwal, tglAkhir, bulan, tahun) {
        mode = ['harian', 'rentang', 'bulanan', 'tahunan', 'semua'].indexOf(mode) !== -1 ? mode : 'harian';
        if (mode === 'harian') {
            var dt = parseYmdLocal(tanggal) || new Date();
            var d = formatYmd(dt);
            return {
                mode: 'harian',
                start_date: d,
                end_date: d,
                period_label: HARI_NAMES[dt.getDay()] + ', ' + pad2(dt.getDate()) + ' ' + BULAN_NAMES[dt.getMonth() + 1] + ' ' + dt.getFullYear()
            };
        }
        if (mode === 'semua') {
            return {
                mode: 'semua',
                start_date: '2000-01-01',
                end_date: '2099-12-31',
                period_label: 'Seluruh Periode'
            };
        }
        if (mode === 'bulanan') {
            var y = Number(tahun) || (new Date()).getFullYear();
            var m = Number(bulan) || ((new Date()).getMonth() + 1);
            if (m < 1 || m > 12) m = (new Date()).getMonth() + 1;
            var start = y + '-' + pad2(m) + '-01';
            var end = y + '-' + pad2(m) + '-' + pad2(daysInMonth(y, m));
            return {
                mode: 'bulanan',
                start_date: start,
                end_date: end,
                period_label: 'Bulan ' + BULAN_NAMES[m] + ' ' + y
            };
        }
        if (mode === 'tahunan') {
            var yr = Number(tahun) || (new Date()).getFullYear();
            return {
                mode: 'tahunan',
                start_date: yr + '-01-01',
                end_date: yr + '-12-31',
                period_label: 'Tahun ' + yr
            };
        }
        var d1 = parseYmdLocal(tglAwal);
        var d2 = parseYmdLocal(tglAkhir);
        var s1 = d1 ? formatYmd(d1) : formatYmd(new Date());
        var s2 = d2 ? formatYmd(d2) : formatYmd(new Date());
        if (s1 > s2) {
            var tmp = s1; s1 = s2; s2 = tmp;
        }
        return {
            mode: 'rentang',
            start_date: s1,
            end_date: s2,
            period_label: formatDmy(s1) + ' s/d ' + formatDmy(s2)
        };
    }

    function filterTab1Rows(dataset, params) {
        var period = resolvePeriodRange(
            params.mode_periode,
            params.tanggal,
            params.tgl_awal,
            params.tgl_akhir,
            params.bulan,
            params.tahun
        );
        var unitAsal = String(params.unit_asal || 'all');
        var caraBayar = String(params.cara_bayar || 'all');
        var statusPeriksa = String(params.status_periksa || 'all');

        var rows = (dataset && dataset.tab1_rows) ? dataset.tab1_rows : [];
        var filtered = [];
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (r.ymd < period.start_date || r.ymd > period.end_date) continue;
            if (unitAsal !== 'all' && String(r.uid) !== unitAsal) continue;
            if (caraBayar !== 'all' && r.cb !== caraBayar) continue;
            if (statusPeriksa !== 'all' && r.st !== statusPeriksa) continue;
            filtered.push(r);
        }
        return { period: period, rows: filtered };
    }

    function queryTab1(dataset, params) {
        var res = filterTab1Rows(dataset, params);
        var period = res.period;
        var filtered = res.rows;

        var trendGranularity = 'hari';
        var bucketKeys = [];
        var bucketLabels = [];
        var tooltipTitles = [];

        if (period.mode === 'harian') {
            trendGranularity = 'jam';
            var minH = 6, maxH = 21;
            for (var i = 0; i < filtered.length; i++) {
                var hh = Number(String(filtered[i].hm || '00:00').slice(0, 2));
                if (!isNaN(hh)) {
                    if (hh < minH) minH = hh;
                    if (hh > maxH) maxH = hh;
                }
            }
            for (var h = minH; h <= maxH; h++) {
                var hk = pad2(h);
                bucketKeys.push(hk);
                bucketLabels.push(hk + ':00');
                tooltipTitles.push(period.period_label + ' • Jam ' + hk + ':00');
            }
        } else if (period.mode === 'tahunan') {
            trendGranularity = 'bulan';
            var yrStr = period.start_date.slice(0, 4);
            for (var m = 1; m <= 12; m++) {
                var mk = pad2(m);
                bucketKeys.push(mk);
                bucketLabels.push(BULAN_SHORT[m]);
                tooltipTitles.push('Bulan ' + BULAN_NAMES[m] + ' ' + yrStr);
            }
        } else if (period.mode === 'semua') {
            trendGranularity = 'tahun';
            var minY = null, maxY = null;
            for (var fi = 0; fi < filtered.length; fi++) {
                var yVal = Number(String(filtered[fi].ymd || '').slice(0, 4));
                if (!isNaN(yVal) && yVal >= 2000) {
                    if (minY === null || yVal < minY) minY = yVal;
                    if (maxY === null || yVal > maxY) maxY = yVal;
                }
            }
            if (minY === null || maxY === null) {
                minY = (new Date()).getFullYear();
                maxY = minY;
            }
            for (var yy = minY; yy <= maxY; yy++) {
                var yk = String(yy);
                bucketKeys.push(yk);
                bucketLabels.push(yk);
                tooltipTitles.push('Tahun ' + yk);
            }
            period.period_label = (minY === maxY) ? ('Seluruh Periode (' + minY + ')') : ('Seluruh Periode (' + minY + ' - ' + maxY + ')');
        } else {
            trendGranularity = 'hari';
            var sameMonth = (period.start_date.slice(0, 7) === period.end_date.slice(0, 7));
            var currDt = parseYmdLocal(period.start_date);
            var endDt = parseYmdLocal(period.end_date);
            var steps = 0;
            while (currDt && endDt && currDt <= endDt && steps < 366) {
                var ymd = formatYmd(currDt);
                bucketKeys.push(ymd);
                bucketLabels.push((period.mode === 'bulanan' || sameMonth) ? pad2(currDt.getDate()) : (pad2(currDt.getDate()) + '/' + pad2(currDt.getMonth() + 1)));
                tooltipTitles.push(
                    HARI_NAMES[currDt.getDay()] + ', Tanggal ' + pad2(currDt.getDate()) + ' ' + BULAN_NAMES[currDt.getMonth() + 1] + ' ' + currDt.getFullYear()
                );
                currDt.setDate(currDt.getDate() + 1);
                steps++;
            }
        }

        var bucketIdxMap = {};
        var trendTotals = [], trendSelesai = [], trendBelum = [], trendBatal = [];
        var trendLkBaru = [], trendLkLama = [], trendPrBaru = [], trendPrLama = [];
        for (var b = 0; b < bucketKeys.length; b++) {
            bucketIdxMap[bucketKeys[b]] = b;
            trendTotals.push(0); trendSelesai.push(0); trendBelum.push(0); trendBatal.push(0);
            trendLkBaru.push(0); trendLkLama.push(0); trendPrBaru.push(0); trendPrLama.push(0);
        }

        var pembiayaanCols = ['BAYAR', 'ASKES PNS DAERAH', 'NON PBI PEKERJA MANDIRI', 'PBI APBN', 'JAMKESDA', 'GRATIS/DLL'];
        var pembiayaanCnts = {};
        pembiayaanCols.forEach(function (c) { pembiayaanCnts[c] = 0; });

        var ruanganMap = {}, unitMap = {}, topPemMap = {};
        var baruCnt = 0, lamaCnt = 0, lkCnt = 0, prCnt = 0;
        var kg = [0, 0, 0, 0]; // BARU L, LAMA L, BARU P, LAMA P
        var ku = [0, 0, 0, 0, 0, 0];

        var totalSelesai = 0, totalBelum = 0, totalBatal = 0, totalItemTes = 0;
        var formatted = [];

        for (var idx = 0; idx < filtered.length; idx++) {
            var row = filtered[idx];
            if (row.st === 'selesai') totalSelesai++;
            else if (row.st === 'batal') totalBatal++;
            else totalBelum++;

            if (pembiayaanCnts.hasOwnProperty(row.cb)) pembiayaanCnts[row.cb]++;

            var isLaki = (row.jk === 'L');
            var isBaru = (Number(row.baru) === 1);
            var blKey = isBaru ? 'baru' : 'lama';
            var demoKey = isLaki ? (isBaru ? 'lk_baru' : 'lk_lama') : (isBaru ? 'pr_baru' : 'pr_lama');

            var bkey = (trendGranularity === 'jam') ? String(row.hm || '00:00').slice(0, 2)
                : ((trendGranularity === 'bulan') ? String(row.ymd || '').slice(5, 7)
                    : ((trendGranularity === 'tahun') ? String(row.ymd || '').slice(0, 4) : row.ymd));
            if (bucketIdxMap.hasOwnProperty(bkey)) {
                var bi = bucketIdxMap[bkey];
                trendTotals[bi]++;
                if (row.st === 'selesai') trendSelesai[bi]++;
                else if (row.st === 'batal') trendBatal[bi]++;
                else trendBelum[bi]++;

                if (demoKey === 'lk_baru') trendLkBaru[bi]++;
                else if (demoKey === 'lk_lama') trendLkLama[bi]++;
                else if (demoKey === 'pr_baru') trendPrBaru[bi]++;
                else trendPrLama[bi]++;
            }

            var unitNm = row.unm || 'Lainnya';
            var ruangNm = row.rng || 'Tanpa Ruangan';
            var rKey = unitNm + '||' + ruangNm;
            if (!ruanganMap[rKey]) {
                ruanganMap[rKey] = { label: ruangNm, unit: unitNm, selesai: 0, belum: 0, batal: 0, baru: 0, lama: 0, lk_baru: 0, lk_lama: 0, pr_baru: 0, pr_lama: 0, total: 0 };
            }
            ruanganMap[rKey][row.st]++;
            ruanganMap[rKey][blKey]++;
            ruanganMap[rKey][demoKey]++;
            ruanganMap[rKey].total++;

            if (!unitMap[unitNm]) {
                unitMap[unitNm] = { label: unitNm, selesai: 0, belum: 0, batal: 0, baru: 0, lama: 0, lk_baru: 0, lk_lama: 0, pr_baru: 0, pr_lama: 0, total: 0 };
            }
            unitMap[unitNm][row.st]++;
            unitMap[unitNm][blKey]++;
            unitMap[unitNm][demoKey]++;
            unitMap[unitNm].total++;

            if (isBaru) baruCnt++; else lamaCnt++;
            if (isLaki) lkCnt++; else prCnt++;
            if (isBaru && isLaki) kg[0]++;
            else if (!isBaru && isLaki) kg[1]++;
            else if (isBaru && !isLaki) kg[2]++;
            else kg[3]++;

            if (row.uid === 1) ku[isBaru ? 0 : 1]++;
            else if (row.uid === 2) ku[isBaru ? 2 : 3]++;
            else if (row.uid === 3) ku[isBaru ? 4 : 5]++;

            var items = Array.isArray(row.items) ? row.items : [];
            totalItemTes += items.length;
            var htmlLayanan = '<ul style="margin: 0; padding-left: 16px; list-style-type: square;">';
            if (items.length) {
                for (var k = 0; k < items.length; k++) {
                    var lay = items[k];
                    topPemMap[lay] = (topPemMap[lay] || 0) + 1;
                    var spm = detectSpesimenNama(lay);
                    var bCls = (spm === 'Urin') ? 'label-warning' : ((spm === 'Sputum') ? 'label-danger' : 'label-primary');
                    htmlLayanan += '<li><strong>' + escHtml(lay) + '</strong> <span class="label ' + bCls + '" style="font-size: 9px; padding: 1px 4px;">' + spm + '</span></li>';
                }
            } else {
                htmlLayanan += '<li class="text-muted"><em>Belum ada rincian item</em></li>';
            }
            htmlLayanan += '</ul>';

            var cbBadge = 'bg-gray';
            if (row.cb === 'BAYAR') cbBadge = 'bg-yellow';
            else if (row.cb === 'PBI APBN') cbBadge = 'bg-green';
            else if (row.cb === 'NON PBI PEKERJA MANDIRI') cbBadge = 'bg-aqua';
            else if (row.cb === 'ASKES PNS DAERAH') cbBadge = 'bg-blue';
            else if (row.cb === 'JAMKESDA') cbBadge = 'bg-purple';

            var stBadge = '';
            if (row.st === 'selesai') {
                stBadge = '<span class="label label-success" style="font-size: 11px;"><i class="fa fa-check"></i> Selesai</span><br/><small class="text-muted">' + escHtml(row.sub) + '</small>';
            } else if (row.st === 'batal') {
                stBadge = '<span class="label label-danger" style="font-size: 11px;"><i class="fa fa-times-circle"></i> Batal</span><br/><small class="text-muted">' + escHtml(row.sub) + '</small>';
            } else {
                stBadge = '<span class="label label-warning" style="font-size: 11px;"><i class="fa fa-hourglass-half"></i> Belum</span><br/><small class="text-muted">' + escHtml(row.sub) + '</small>';
            }

            var noOrderHtml = row.np
                ? '<code>' + escHtml(row.np) + '</code><br/><small class="text-muted">Antrian: ' + escHtml(row.id) + '</small>'
                : '<code class="text-muted">' + escHtml(row.id) + '</code><br/><small class="text-muted">Belum Verif</small>';

            var btnAksi = row.np
                ? '<button type="button" class="btn btn-primary btn-xs btn-demo-copy-np" data-np="' + escHtml(row.np) + '" data-antrian="' + escHtml(row.id) + '" title="Salin No Periksa untuk cek di SIMRS"><i class="fa fa-copy"></i> Cek</button>'
                : '<span class="text-muted">-</span>';

            formatted.push({
                no: idx + 1,
                tgl_request: formatDmy(row.ymd) + ' ' + (row.hm || ''),
                no_order: noOrderHtml,
                no_reg_rm: '<strong>' + escHtml(row.rm) + '</strong><br/><small class="text-muted">' + escHtml(row.reg) + '</small>',
                pasien_info: '<strong>' + escHtml(row.nm) + '</strong><br/><small class="text-muted">' + (isLaki ? 'Laki-laki' : 'Perempuan') + ', ' + escHtml(row.umur || '-') + '</small>',
                unit_ruangan: '<strong>' + escHtml(unitNm) + '</strong><br/><small class="text-muted">' + escHtml(ruangNm) + '</small>',
                cara_bayar: '<span class="badge ' + cbBadge + '" style="font-weight: 500;">' + escHtml(row.cb) + '</span>',
                dokter_pengirim: row.dpeng && row.dpeng !== '-' ? escHtml(row.dpeng) : '<span class="text-muted">-</span>',
                dokter_pj: row.dpj && row.dpj !== '-' ? escHtml(row.dpj) : '<span class="text-muted">-</span>',
                layanan_html: htmlLayanan,
                status_badge: stBadge,
                aksi: btnAksi
            });
        }

        var ruanganBreakdown = Object.keys(ruanganMap).map(function (k) { return ruanganMap[k]; })
            .sort(function (a, b) { return b.total - a.total; });
        var unitBreakdown = Object.keys(unitMap).map(function (k) { return unitMap[k]; })
            .sort(function (a, b) { return b.total - a.total; });

        var topPemPairs = Object.keys(topPemMap).map(function (k) { return [k, topPemMap[k]]; })
            .sort(function (a, b) { return b[1] - a[1]; })
            .slice(0, 10);

        return {
            data: formatted,
            summary: {
                total_kunjungan: filtered.length,
                total_selesai: totalSelesai,
                total_belum: totalBelum,
                total_batal: totalBatal,
                total_item_tes: totalItemTes,
                period_label: period.period_label,
                mode_periode: period.mode
            },
            charts: {
                trend_granularity: trendGranularity,
                trend_labels: bucketLabels,
                trend_tooltip_titles: tooltipTitles,
                trend_totals: trendTotals,
                trend_selesai: trendSelesai,
                trend_belum: trendBelum,
                trend_batal: trendBatal,
                trend_lk_baru: trendLkBaru,
                trend_lk_lama: trendLkLama,
                trend_pr_baru: trendPrBaru,
                trend_pr_lama: trendPrLama,
                baru_lama_labels: ['Baru', 'Lama'],
                baru_lama_values: [baruCnt, lamaCnt],
                ruangan_breakdown: ruanganBreakdown,
                unit_breakdown: unitBreakdown,
                pembiayaan_labels: pembiayaanCols,
                pembiayaan_values: pembiayaanCols.map(function (c) { return pembiayaanCnts[c]; }),
                kelamin_labels: ['Laki-Laki', 'Perempuan'],
                kelamin_values: [lkCnt, prCnt],
                kunj_gender_labels: ['BARU LAKI-LAKI', 'LAMA LAKI-LAKI', 'BARU PEREMPUAN', 'LAMA PEREMPUAN'],
                kunj_gender_values: kg,
                kunj_unit_labels: ['BARU RAJAL', 'LAMA RAJAL', 'BARU R. INAP', 'LAMA R. INAP', 'BARU IGD', 'LAMA IGD'],
                kunj_unit_values: ku,
                top_pem_labels: topPemPairs.map(function (p) { return p[0]; }),
                top_pem_values: topPemPairs.map(function (p) { return p[1]; })
            }
        };
    }

    function queryTab2(dataset, params) {
        var d1 = parseYmdLocal(params.tgl_awal) || new Date();
        var d2 = parseYmdLocal(params.tgl_akhir) || new Date();
        var s1 = formatYmd(d1);
        var s2 = formatYmd(d2);
        if (s1 > s2) { var t = s1; s1 = s2; s2 = t; }

        var unitAsal = String(params.unit_asal || 'all');
        var statusPeriksa = String(params.status_periksa || 'all');
        var spmStatus = String(params.spm_status || 'all');

        var bucketKeys = [], bucketLabels = [], sumTat = [], cntTat = [], bucketIdx = {};
        var curr = parseYmdLocal(s1), end = parseYmdLocal(s2), steps = 0;
        while (curr && end && curr <= end && steps < 366) {
            var k = formatYmd(curr);
            bucketIdx[k] = bucketKeys.length;
            bucketKeys.push(k);
            bucketLabels.push(pad2(curr.getDate()) + '/' + pad2(curr.getMonth() + 1));
            sumTat.push(0);
            cntTat.push(0);
            curr.setDate(curr.getDate() + 1);
            steps++;
        }

        var rows = (dataset && dataset.tab2_rows) ? dataset.tab2_rows : [];
        var cntMem = 0, cntMel = 0, cntPros = 0, sumDur = 0, cntSel = 0;
        var formatted = [], rawMatches = [];
        var no = 1;

        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (r.ymd < s1 || r.ymd > s2) continue;
            if (unitAsal !== 'all' && String(r.uid) !== unitAsal) continue;
            if (statusPeriksa !== 'all' && r.sp !== statusPeriksa) continue;
            if (spmStatus !== 'all' && r.spm !== spmStatus) continue;

            if (r.spm === 'memenuhi') cntMem++;
            else if (r.spm === 'melebihi') cntMel++;
            else cntPros++;

            if (r.sp === 'Y' && r.dur !== null && r.dur !== undefined) {
                sumDur += Number(r.dur);
                cntSel++;
                if (bucketIdx.hasOwnProperty(r.ymd)) {
                    sumTat[bucketIdx[r.ymd]] += Number(r.dur);
                    cntTat[bucketIdx[r.ymd]]++;
                }
            }

            var spmBadge = (r.spm === 'memenuhi')
                ? '<span class="label label-success"><i class="fa fa-check-circle"></i> Memenuhi SPM (&le; 60 mnt)</span>'
                : ((r.spm === 'melebihi')
                    ? '<span class="label label-danger"><i class="fa fa-warning"></i> Melebihi SPM (&gt; 60 mnt)</span>'
                    : '<span class="label label-warning"><i class="fa fa-clock-o"></i> Dalam Pengerjaan</span>');

            var statusBadge = (r.sp === 'Y')
                ? '<span class="label label-success">Selesai</span>'
                : '<span class="label label-warning">Belum</span>';

            rawMatches.push(r);
            formatted.push({
                no: no++,
                tgl_periksa: formatDmy(r.ymd),
                no_periksa: '<code>' + escHtml(r.np) + '</code>',
                nama_pasien: '<strong>' + escHtml(r.nm) + '</strong><br/><small class="text-muted">RM: ' + escHtml(r.rm) + '</small>',
                unit_ruangan: '<strong>' + escHtml(r.unm) + '</strong><br/><small class="text-muted">' + escHtml(r.rng) + '</small>',
                t1_order: escHtml(r.t1),
                t2_sampling: escHtml(r.t2),
                t4_uji: escHtml(r.t4),
                t5_selesai: escHtml(r.t5),
                durasi_tat: (r.dur !== null && r.dur !== undefined) ? '<strong>' + r.dur + '</strong> mnt' : '-',
                status_periksa: statusBadge,
                status_spm: spmBadge
            });
        }

        var dailyAvg = bucketKeys.map(function (_, bi) {
            return cntTat[bi] > 0 ? Math.round((sumTat[bi] / cntTat[bi]) * 10) / 10 : 0;
        });

        return {
            data: formatted,
            raw_rows: rawMatches,
            s1: s1,
            s2: s2,
            summary: {
                total_dievaluasi: formatted.length,
                avg_tat_menit: cntSel > 0 ? Math.round((sumDur / cntSel) * 10) / 10 : 0,
                cnt_memenuhi: cntMem,
                pct_spm: cntSel > 0 ? Math.round((cntMem / cntSel) * 1000) / 10 : 0,
                cnt_melebihi: cntMel,
                cnt_proses: cntPros
            },
            charts: {
                daily_labels: bucketLabels,
                daily_avg_tat: dailyAvg,
                spm_labels: ['Memenuhi SPM (<= 60m)', 'Melebihi SPM (> 60m)', 'Belum Selesai'],
                spm_values: [cntMem, cntMel, cntPros]
            }
        };
    }

    function queryTab3(dataset, tahun, unitFilter) {
        var map = (dataset && dataset.tab3_rekap) ? dataset.tab3_rekap : {};
        var key = String(tahun || '2026') + '_' + String(unitFilter || 'all');
        return map[key] || null;
    }

    function downloadXlsBlob(filename, htmlContent) {
        var blob = new Blob(['\ufeff' + htmlContent], { type: 'application/vnd.ms-excel;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
    }

    function exportTab1Excel(dataset, params) {
        var res = filterTab1Rows(dataset, params);
        var p = res.period;
        var rows = res.rows;
        var fname = 'Buku_Register_Kunjungan_Lab_DEMO_' + p.start_date.replace(/-/g, '') + '_' + p.end_date.replace(/-/g, '') + '.xls';

        var out = [];
        out.push('<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">');
        out.push('<head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>Buku Register Kunjungan Laboratorium (Demo)</title>');
        out.push('<style>body{font-family:Arial,sans-serif;font-size:11px;}table{border-collapse:collapse;width:100%;}th{background-color:#003366;color:#fff;border:1px solid #000;padding:6px;text-align:center;}td{border:1px solid #000;padding:5px;vertical-align:top;}.str{mso-number-format:"\\@";}.text-center{text-align:center;}</style></head><body>');
        out.push('<h3>PEMERINTAH PROVINSI LAMPUNG - RUMAH SAKIT JIWA DAERAH</h3>');
        out.push('<h4>BUKU REGISTER KUNJUNGAN LABORATORIUM (DATASET UJI TERPSEUDONIMISASI)</h4>');
        out.push('<p>Periode: ' + escHtml(p.period_label) + ' | Diekspor dari Demo Uji</p>');
        out.push('<table><thead><tr><th>No</th><th>Tgl &amp; Jam Request</th><th>No Periksa</th><th>No Antrian</th><th>No Reg</th><th>No RM</th><th>Nama Pasien (Uji)</th><th>JK</th><th>Umur</th><th>Unit / Ruangan</th><th>Kategori Pembiayaan</th><th>Dokter Pengirim</th><th>Dokter PJ Lab</th><th>Layanan &amp; Pemeriksaan</th><th>Status</th><th>Keterangan Tahap</th></tr></thead><tbody>');

        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var items = Array.isArray(r.items) ? r.items.map(function (l) { return l + ' (' + detectSpesimenNama(l) + ')'; }).join(', ') : '-';
            var stLabel = (r.st === 'selesai') ? 'SELESAI' : ((r.st === 'batal') ? 'BATAL' : 'BELUM');
            out.push('<tr>');
            out.push('<td class="text-center">' + (i + 1) + '</td>');
            out.push('<td class="text-center">' + formatDmy(r.ymd) + ' ' + escHtml(r.hm) + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.np || '-') + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.id) + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.reg || '-') + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.rm || '-') + '</td>');
            out.push('<td>' + escHtml(r.nm) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.jk) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.umur || '-') + '</td>');
            out.push('<td>' + escHtml(r.unm + ' / ' + r.rng) + '</td>');
            out.push('<td>' + escHtml(r.cb) + '</td>');
            out.push('<td>' + escHtml(r.dpeng || '-') + '</td>');
            out.push('<td>' + escHtml(r.dpj || '-') + '</td>');
            out.push('<td>' + escHtml(items || '-') + '</td>');
            out.push('<td class="text-center">' + stLabel + '</td>');
            out.push('<td>' + escHtml(r.sub) + '</td>');
            out.push('</tr>');
        }
        out.push('</tbody></table></body></html>');
        downloadXlsBlob(fname, out.join(''));
    }

    function exportTab2Excel(dataset, params) {
        var res = queryTab2(dataset, params);
        var rows = res.raw_rows;
        var fname = 'Evaluasi_TAT_SPM_Lab_DEMO_' + res.s1.replace(/-/g, '') + '_' + res.s2.replace(/-/g, '') + '.xls';
        var out = [];
        out.push('<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">');
        out.push('<head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>Evaluasi TAT &amp; SPM Lab (Demo)</title>');
        out.push('<style>body{font-family:Arial,sans-serif;font-size:11px;}table{border-collapse:collapse;width:100%;}th{background-color:#d97706;color:#fff;border:1px solid #000;padding:6px;text-align:center;}td{border:1px solid #000;padding:5px;vertical-align:middle;}.str{mso-number-format:"\\@";}.text-center{text-align:center;}.text-right{text-align:right;}</style></head><body>');
        out.push('<h3>PEMERINTAH PROVINSI LAMPUNG - RUMAH SAKIT JIWA DAERAH</h3>');
        out.push('<h4>LAPORAN EVALUASI WAKTU PELAYANAN TAT / SPM (PRATINJAU DEMO)</h4>');
        out.push('<p>Periode: ' + formatDmy(res.s1) + ' s/d ' + formatDmy(res.s2) + '</p>');
        out.push('<table><thead><tr><th>No</th><th>Tanggal Periksa</th><th>No Periksa</th><th>No RM (Uji)</th><th>Nama Pasien (Uji)</th><th>Unit Asal / Ruangan</th><th>T1 Order</th><th>T2 Sampling / Verif</th><th>T4 Mulai Alat</th><th>T5 Selesai</th><th>Durasi TAT (Mnt)</th><th>Status</th><th>Capaian SPM</th></tr></thead><tbody>');
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var spmLbl = (r.spm === 'memenuhi') ? 'MEMENUHI SPM (<= 60 mnt)' : ((r.spm === 'melebihi') ? 'MELEBIHI SPM (> 60 mnt)' : 'DALAM PENGERJAAN');
            out.push('<tr>');
            out.push('<td class="text-center">' + (i + 1) + '</td>');
            out.push('<td class="text-center">' + formatDmy(r.ymd) + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.np) + '</td>');
            out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(r.rm) + '</td>');
            out.push('<td>' + escHtml(r.nm) + '</td>');
            out.push('<td>' + escHtml(r.unm + ' / ' + r.rng) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.t1) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.t2) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.t4) + '</td>');
            out.push('<td class="text-center">' + escHtml(r.t5) + '</td>');
            out.push('<td class="text-right">' + (r.dur !== null && r.dur !== undefined ? r.dur : '-') + '</td>');
            out.push('<td class="text-center">' + (r.sp === 'Y' ? 'SELESAI' : 'BELUM SELESAI') + '</td>');
            out.push('<td class="text-center">' + spmLbl + '</td>');
            out.push('</tr>');
        }
        out.push('</tbody></table></body></html>');
        downloadXlsBlob(fname, out.join(''));
    }

    global.SimrsLabDemoEngine = {
        decryptDemoDataset: decryptDemoDataset,
        queryTab1: queryTab1,
        queryTab2: queryTab2,
        queryTab3: queryTab3,
        exportTab1Excel: exportTab1Excel,
        exportTab2Excel: exportTab2Excel,
        downloadXlsBlob: downloadXlsBlob
    };
})(window);
