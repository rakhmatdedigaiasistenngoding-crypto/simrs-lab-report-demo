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

    function formatNumId(v) {
        return Number(v || 0).toLocaleString('id-ID');
    }

    function formatPctId(num, denom) {
        if (!denom || denom <= 0) return '0,0%';
        return ((Number(num || 0) / Number(denom)) * 100).toFixed(1).replace('.', ',') + '%';
    }

    function formatTglIndo(ymd) {
        var dt = parseYmdLocal(ymd);
        if (!dt) return String(ymd || '');
        return pad2(dt.getDate()) + ' ' + BULAN_NAMES[dt.getMonth() + 1] + ' ' + dt.getFullYear();
    }

    function resolveUnitLabel(uid) {
        var u = String(uid || 'all');
        if (u === '1') return 'Rawat Jalan';
        if (u === '2') return 'Rawat Inap';
        if (u === '3') return 'IGD';
        return 'Semua Unit';
    }

    function getUnitKey(uid) {
        var u = Number(uid || 0);
        if (u === 1) return 'rajal';
        if (u === 2) return 'ranap';
        if (u === 3) return 'igd';
        return 'lainnya';
    }

    function parseReportSections(raw, allowed, defList) {
        var parts = String(raw || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            if (allowed.indexOf(parts[i]) !== -1 && out.indexOf(parts[i]) === -1) {
                out.push(parts[i]);
            }
        }
        return out.length ? out : defList.slice();
    }

    function buildAdaptiveBuckets(period, timestamps, allowHourly) {
        var bulanUpper = ['', 'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
        var buckets = {};
        var bucketOrder = [];
        var mode = period.mode;

        if (mode === 'harian') {
            if (allowHourly) {
                var minH = 6, maxH = 21;
                for (var i = 0; i < timestamps.length; i++) {
                    var hm = timestamps[i].hm;
                    if (hm) {
                        var h = Number(String(hm).slice(0, 2));
                        if (!isNaN(h)) {
                            if (h < minH) minH = h;
                            if (h > maxH) maxH = h;
                        }
                    }
                }
                for (var hr = minH; hr <= maxH; hr++) {
                    var hk = pad2(hr);
                    buckets[hk] = hk + ':00 - ' + hk + ':59';
                    bucketOrder.push(hk);
                }
                return { granularity: 'jam', col_label: 'WAKTU / JAM', buckets: buckets, order: bucketOrder };
            }
            var dk = period.start_date;
            buckets[dk] = formatDmy(dk);
            bucketOrder.push(dk);
            return { granularity: 'hari', col_label: 'TANGGAL', buckets: buckets, order: bucketOrder };
        }

        if (mode === 'tahunan') {
            for (var m = 1; m <= 12; m++) {
                var mk = pad2(m);
                buckets[mk] = bulanUpper[m];
                bucketOrder.push(mk);
            }
            return { granularity: 'bulan', col_label: 'BULAN', buckets: buckets, order: bucketOrder };
        }

        if (mode === 'semua') {
            var minY = null, maxY = null;
            for (var ti = 0; ti < timestamps.length; ti++) {
                var yVal = Number(String(timestamps[ti].ymd || '').slice(0, 4));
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
                buckets[yk] = 'TAHUN ' + yk;
                bucketOrder.push(yk);
            }
            return { granularity: 'tahun', col_label: 'TAHUN', buckets: buckets, order: bucketOrder };
        }

        var d1 = parseYmdLocal(period.start_date);
        var d2 = parseYmdLocal(period.end_date);
        var diffDays = (d1 && d2) ? Math.round((d2.getTime() - d1.getTime()) / 86400000) : 0;

        if (mode === 'rentang' && diffDays > 62) {
            var currM = new Date(d1.getFullYear(), d1.getMonth(), 1);
            var endM = new Date(d2.getFullYear(), d2.getMonth(), 1);
            var guard = 0;
            while (currM <= endM && guard < 60) {
                var ymk = currM.getFullYear() + '-' + pad2(currM.getMonth() + 1);
                buckets[ymk] = String(BULAN_SHORT[currM.getMonth() + 1] || '').toUpperCase() + ' ' + currM.getFullYear();
                bucketOrder.push(ymk);
                currM.setMonth(currM.getMonth() + 1);
                guard++;
            }
            return { granularity: 'bulan_tahun', col_label: 'BULAN', buckets: buckets, order: bucketOrder };
        }

        var currD = parseYmdLocal(period.start_date);
        var endD = parseYmdLocal(period.end_date);
        var steps = 0;
        while (currD && endD && currD <= endD && steps < 65) {
            var ymdKey = formatYmd(currD);
            buckets[ymdKey] = formatDmy(ymdKey);
            bucketOrder.push(ymdKey);
            currD.setDate(currD.getDate() + 1);
            steps++;
        }
        return { granularity: 'hari', col_label: 'TANGGAL', buckets: buckets, order: bucketOrder };
    }

    function extractBucketKey(ymd, hm, gran) {
        if (gran === 'jam') return String(hm || '00:00').slice(0, 2);
        if (gran === 'bulan') return String(ymd || '').slice(5, 7);
        if (gran === 'bulan_tahun') return String(ymd || '').slice(0, 7);
        if (gran === 'tahun') return String(ymd || '').slice(0, 4);
        return String(ymd || '');
    }

    function queryTab2Pemeriksaan(dataset, params) {
        params = params || {};
        var res = filterTab1Rows(dataset, {
            mode_periode: params.mode_periode || 'bulanan',
            tanggal: params.tanggal,
            tgl_awal: params.tgl_awal,
            tgl_akhir: params.tgl_akhir,
            bulan: params.bulan,
            tahun: params.tahun,
            unit_asal: params.unit_asal || 'all',
            cara_bayar: 'all',
            status_periksa: params.status_periksa || 'all'
        });
        var period = res.period;
        var rows = res.rows;
        var unitAsal = String(params.unit_asal || 'all');
        var statusPeriksa = String(params.status_periksa || 'all');

        var topMap = {};
        var totalItemPem = 0;
        var tsList = [];
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            tsList.push({ ymd: r.ymd, hm: r.hm });
            var uKey = getUnitKey(r.uid);
            var items = Array.isArray(r.items) ? r.items : [];
            for (var j = 0; j < items.length; j++) {
                var lay = String(items[j] || '').trim();
                if (!lay) continue;
                if (!topMap[lay]) {
                    topMap[lay] = { nama: lay, spesimen: detectSpesimenNama(lay), rajal: 0, ranap: 0, igd: 0, lainnya: 0, total: 0, pct: 0 };
                }
                topMap[lay][uKey]++;
                topMap[lay].total++;
                totalItemPem++;
            }
        }

        var adaptive = buildAdaptiveBuckets(period, tsList, false);
        if (period.mode === 'semua' && adaptive.order.length) {
            var minY = adaptive.order[0];
            var maxY = adaptive.order[adaptive.order.length - 1];
            period.period_label = (minY === maxY) ? ('Seluruh Periode (' + minY + ')') : ('Seluruh Periode (' + minY + ' - ' + maxY + ')');
        }

        var COLS_PEMERIKSAAN = [
            'HEMATOLOGI', 'CHOLESTEROL', 'TRIGLISERIN', 'UREUM', 'CREATININ',
            'GD PUASA', 'GDPP', 'GDS', 'SGPT', 'SGOT', 'AS. URAT', 'PP TEST',
            'URINE', 'COCAIN', 'OPIATE/MOP', 'AMPHETAMIN/METHE', 'CANABIS/THC',
            'BENZO', 'MALARIA', 'WIDAL', 'HBSAg', 'HIV', 'ELEKTROLIT', 'LAINNYA'
        ];
        var KEGIATAN_DEFS = [
            ['HEMATOLOGI', 'HEMOGLOBIN'],
            ['HEMATOLOGI', 'EOSINOFIL'],
            ['HEMATOLOGI', 'ERITROSIT'],
            ['HEMATOLOGI', 'LEUKOSIT'],
            ['HEMATOLOGI', 'TROMBOSIT'],
            ['HEMATOLOGI', 'HEMATOKRIT'],
            ['KIMIA KLINIK', 'ASAM URAT'],
            ['KIMIA KLINIK', 'KREATININ'],
            ['KIMIA KLINIK', 'UREA/BUN'],
            ['KIMIA KLINIK', 'GLUKOSA'],
            ['KIMIA KLINIK', 'KOLESTEROL TOTAL'],
            ['KIMIA KLINIK', 'TRIGLISERIDA'],
            ['KIMIA KLINIK', 'GOT'],
            ['KIMIA KLINIK', 'GPT'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'TES KEHAMILAN'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'URINALISA'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'WIDAL'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'HBSAg / HIV'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'NAPZA'],
            ['URINALISA / SEROLOGI / NAPZA / LAINNYA', 'ELEKTROLIT']
        ];
        var COLS_KEGIATAN = KEGIATAN_DEFS.map(function (d) { return d[1]; });
        var KEG_GROUP_MAP = {};
        KEGIATAN_DEFS.forEach(function (d) { KEG_GROUP_MAP[d[1]] = d[0]; });

        var catPemUnit = {};
        COLS_PEMERIKSAAN.forEach(function (c) {
            catPemUnit[c] = { kategori: c, rajal: 0, ranap: 0, igd: 0, lainnya: 0, total: 0, pct: 0 };
        });
        var kegUnit = {};
        KEGIATAN_DEFS.forEach(function (d) {
            kegUnit[d[1]] = { kelompok: d[0], parameter: d[1], rajal: 0, ranap: 0, igd: 0, lainnya: 0, total: 0, pct: 0 };
        });
        var kelompokTotals = {
            'HEMATOLOGI': 0,
            'KIMIA KLINIK': 0,
            'URINALISA / SEROLOGI / NAPZA / LAINNYA': 0
        };

        function initMat(cols) {
            var matRowsMap = {};
            var matTotals = {};
            cols.forEach(function (c) { matTotals[c] = 0; });
            adaptive.order.forEach(function (bk) {
                var vals = {};
                cols.forEach(function (c) { vals[c] = 0; });
                matRowsMap[bk] = { label: adaptive.buckets[bk], vals: vals, jumlah: 0 };
            });
            return { col_label: adaptive.col_label, columns: cols, rowsMap: matRowsMap, totals: matTotals, grand_total: 0 };
        }

        var matPem = initMat(COLS_PEMERIKSAAN);
        var matKeg = initMat(COLS_KEGIATAN);

        var catDaily = (dataset && dataset.tab2_cat_daily) ? dataset.tab2_cat_daily : [];
        for (var ci = 0; ci < catDaily.length; ci++) {
            var cr = catDaily[ci];
            if (cr.ymd < period.start_date || cr.ymd > period.end_date) continue;
            if (unitAsal !== 'all' && String(cr.uid) !== unitAsal) continue;
            if (statusPeriksa !== 'all' && cr.st !== statusPeriksa) continue;
            var pCat = cr.c;
            if (!catPemUnit[pCat]) continue;
            var cnt = Number(cr.n || 0);
            var cuKey = getUnitKey(cr.uid);
            catPemUnit[pCat][cuKey] += cnt;
            catPemUnit[pCat].total += cnt;
            var cbk = extractBucketKey(cr.ymd, '00:00', adaptive.granularity);
            if (matPem.rowsMap[cbk]) {
                matPem.rowsMap[cbk].vals[pCat] += cnt;
                matPem.rowsMap[cbk].jumlah += cnt;
                matPem.totals[pCat] += cnt;
                matPem.grand_total += cnt;
            }
        }

        var kegDaily = (dataset && dataset.tab2_keg_daily) ? dataset.tab2_keg_daily : [];
        for (var ki = 0; ki < kegDaily.length; ki++) {
            var kr = kegDaily[ki];
            if (kr.ymd < period.start_date || kr.ymd > period.end_date) continue;
            if (unitAsal !== 'all' && String(kr.uid) !== unitAsal) continue;
            if (statusPeriksa !== 'all' && kr.st !== statusPeriksa) continue;
            var kCat = kr.k;
            if (!kegUnit[kCat]) continue;
            var kCnt = Number(kr.n || 0);
            var kuKey = getUnitKey(kr.uid);
            kegUnit[kCat][kuKey] += kCnt;
            kegUnit[kCat].total += kCnt;
            kelompokTotals[KEG_GROUP_MAP[kCat]] += kCnt;
            var kbk = extractBucketKey(kr.ymd, '00:00', adaptive.granularity);
            if (matKeg.rowsMap[kbk]) {
                matKeg.rowsMap[kbk].vals[kCat] += kCnt;
                matKeg.rowsMap[kbk].jumlah += kCnt;
                matKeg.totals[kCat] += kCnt;
                matKeg.grand_total += kCnt;
            }
        }

        var topList = Object.keys(topMap).map(function (k) { return topMap[k]; })
            .sort(function (a, b) { return b.total - a.total; });
        topList.forEach(function (tp) {
            tp.pct = (totalItemPem > 0) ? Math.round((tp.total / totalItemPem) * 1000) / 10 : 0;
        });

        var catList = Object.keys(catPemUnit).map(function (k) { return catPemUnit[k]; })
            .sort(function (a, b) { return b.total - a.total; });
        catList.forEach(function (row) {
            row.pct = (matPem.grand_total > 0) ? Math.round((row.total / matPem.grand_total) * 1000) / 10 : 0;
        });

        var kegList = KEGIATAN_DEFS.map(function (d) { return kegUnit[d[1]]; });
        kegList.forEach(function (row) {
            row.pct = (matKeg.grand_total > 0) ? Math.round((row.total / matKeg.grand_total) * 1000) / 10 : 0;
        });

        var matPemOut = {
            col_label: matPem.col_label,
            columns: matPem.columns,
            rows: adaptive.order.map(function (bk) { return matPem.rowsMap[bk]; }),
            totals: matPem.totals,
            grand_total: matPem.grand_total
        };
        var matKegOut = {
            col_label: matKeg.col_label,
            columns: matKeg.columns,
            rows: adaptive.order.map(function (bk) { return matKeg.rowsMap[bk]; }),
            totals: matKeg.totals,
            grand_total: matKeg.grand_total
        };

        var top10 = topList.slice(0, 10);
        var top20 = topList.slice(0, 20);
        var top1 = topList.length ? topList[0] : { nama: '-', total: 0 };

        return {
            period: period,
            params: params,
            summary: {
                total_item_pemeriksaan: totalItemPem,
                total_kategori_pem: matPem.grand_total,
                total_parameter_kegiatan: matKeg.grand_total,
                total_kunjungan: rows.length,
                top1_nama: top1.nama,
                top1_jml: top1.total,
                period_label: period.period_label,
                mode_periode: period.mode
            },
            charts: {
                top10_labels: top10.map(function (r) { return r.nama; }),
                top10_values: top10.map(function (r) { return r.total; }),
                top20: top20,
                top_unit_items: topList.slice(0, 15),
                kelompok_labels: Object.keys(kelompokTotals),
                kelompok_values: Object.keys(kelompokTotals).map(function (k) { return kelompokTotals[k]; })
            },
            tables: {
                top_pemeriksaan: topList,
                kategori_pem: catList,
                kegiatan: kegList
            },
            matrices: {
                pemeriksaan: matPemOut,
                kegiatan: matKegOut
            }
        };
    }

    function getAppBaseHref() {
        if (!global.location || !global.location.href) return '';
        return String(global.location.href).replace(/[?#].*$/, '').replace(/[^/]*$/, '');
    }

    function renderReportDocStart(title, isExcel, orient) {
        orient = (orient === 'portrait') ? 'portrait' : 'landscape';
        var baseHref = getAppBaseHref();
        var out = [];
        if (isExcel) {
            out.push('<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">');
            out.push('<head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>' + escHtml(title) + '</title>');
            out.push('<style>body{font-family:Arial,sans-serif;font-size:11px;}table{border-collapse:collapse;width:100%;margin-bottom:14px;}th{background-color:#0f3a68;color:#fff;border:1px solid #000;padding:6px;text-align:center;font-weight:bold;}td{border:1px solid #000;padding:5px;vertical-align:middle;}.num{text-align:right;}.text-center{text-align:center;}.bold{font-weight:bold;}.sum-col{background-color:#fef3c7;font-weight:bold;}.total-row td{background-color:#fde68a;font-weight:bold;}.pct-row td{background-color:#f1f5f9;font-weight:bold;color:#334155;}.str{mso-number-format:"\\@";}.block-title{font-size:12px;font-weight:bold;margin:12px 0 4px 0;color:#0f172a;}.note-igd{font-size:10px;font-style:italic;color:#475569;margin:4px 0 10px 0;}</style></head><body>');
            return out.join('');
        }

        out.push('<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title>');
        if (baseHref) out.push('<base href="' + escHtml(baseHref) + '">');
        out.push('<style id="dynPageOrientation">@page { size: A4 ' + orient + '; margin: 10mm 12mm; }</style>');
        out.push('<style>*{box-sizing:border-box;}body{font-family:Arial,Helvetica,sans-serif;font-size:10.5px;color:#0f172a;margin:0;padding:14px;background:#e2e8f0;}.sheet-page{max-width:1120px;margin:0 auto;background:#fff;padding:16px 20px;box-shadow:0 4px 18px rgba(15,23,42,.18);border-radius:4px;}.print-toolbar{background:#0f172a;color:#fff;padding:9px 14px;margin:0 auto 12px auto;max-width:1120px;display:flex;justify-content:space-between;align-items:center;border-radius:5px;flex-wrap:wrap;gap:8px;}.print-toolbar .btn-p{border:none;padding:6px 12px;border-radius:4px;font-size:12px;font-weight:bold;cursor:pointer;color:#fff;}.btn-cetak{background:#16a34a;}.btn-orient{background:#2563eb;}.btn-tutup{background:#475569;}.kop-table{width:100%;border-collapse:collapse;margin-bottom:4px;}.kop-table td{border:none!important;padding:2px 4px;vertical-align:middle;}.kop-divider{border-top:3px solid #000;border-bottom:1px solid #000;height:4px;margin:4px 0 10px 0;}.doc-title{text-align:center;font-size:13px;font-weight:bold;text-transform:uppercase;letter-spacing:.4px;margin:4px 0 8px 0;color:#0f172a;}.meta-box{width:100%;border-collapse:collapse;margin-bottom:12px;background:#f8fafc;}.meta-box td{border:1px solid #cbd5e1;padding:4px 8px;font-size:10px;}.block-section{margin-bottom:16px;page-break-inside:avoid;}.block-title{font-size:11px;font-weight:bold;padding:5px 8px;background:#f1f5f9;border-left:4px solid #1e3a8a;margin-bottom:5px;color:#0f172a;}.block-sub{font-weight:normal;font-size:10px;color:#475569;margin-left:6px;}table.tbl-resmi{width:100%;border-collapse:collapse;font-size:9.5px;margin-bottom:4px;}table.tbl-resmi th,table.tbl-resmi td{border:1px solid #334155;padding:4px 5px;}table.tbl-resmi th{text-align:center;font-weight:bold;color:#fff;}table.tbl-resmi td.num{text-align:right;font-variant-numeric:tabular-nums;}table.tbl-resmi td.text-center{text-align:center;}table.tbl-resmi td.bold{font-weight:bold;}table.tbl-resmi td.sum-col{background-color:#fef3c7;font-weight:bold;}table.tbl-resmi tr.total-row td{background-color:#fde68a;font-weight:bold;}table.tbl-resmi tr.pct-row td{background-color:#f8fafc;font-weight:bold;color:#334155;}.note-igd{font-size:9.5px;font-style:italic;color:#475569;background:#fffbeb;border-left:3px solid #f59e0b;padding:4px 8px;margin-top:4px;}.ttd-box{width:100%;border-collapse:collapse;margin-top:22px;page-break-inside:avoid;font-size:10.5px;}.ttd-box td{border:none!important;text-align:center;vertical-align:top;width:50%;padding:4px 10px;}@media print{body{background:#fff;padding:0;}.sheet-page{box-shadow:none;padding:0;max-width:100%;border-radius:0;}.no-print{display:none!important;}thead{display:table-header-group;}}</style>');
        out.push('<script>var _currOrient="' + orient + '";function switchPageOrient(){_currOrient=(_currOrient==="landscape")?"portrait":"landscape";var el=document.getElementById("dynPageOrientation");if(el)el.textContent="@page { size: A4 "+_currOrient+"; margin: 10mm 12mm; }";var btn=document.getElementById("btnOrientLabel");if(btn)btn.textContent=(_currOrient==="landscape")?"Mode: A4 Landscape (Ubah ke Portrait)":"Mode: A4 Portrait (Ubah ke Landscape)";}<\/script></head><body>');
        out.push('<div class="print-toolbar no-print"><span><strong>Pratinjau Cetak Resmi RSJD Provinsi Lampung (Portal Uji)</strong> &bull; ' + escHtml(title) + '</span>');
        out.push('<div style="display:flex;gap:6px;align-items:center;"><button type="button" class="btn-p btn-orient" onclick="switchPageOrient()" id="btnOrientLabel">Mode: A4 ' + (orient === 'landscape' ? 'Landscape (Ubah ke Portrait)' : 'Portrait (Ubah ke Landscape)') + '</button>');
        out.push('<button type="button" class="btn-p btn-cetak" onclick="window.print()">Cetak / Simpan PDF</button><button type="button" class="btn-p btn-tutup" onclick="window.close()">Tutup</button></div></div><div class="sheet-page">');
        return out.join('');
    }

    function renderKopResmi(isExcel, judulLaporan, metaPairs) {
        var now = new Date();
        var stamp = pad2(now.getDate()) + '/' + pad2(now.getMonth() + 1) + '/' + now.getFullYear() + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()) + ' WIB';
        if (isExcel) {
            var metaStr = metaPairs.map(function (p) { return escHtml(p[0]) + ': ' + escHtml(p[1]); }).join(' | ');
            return '<h3 style="margin:2px 0;">PEMERINTAH PROVINSI LAMPUNG - RUMAH SAKIT JIWA DAERAH</h3>' +
                '<h4 style="margin:2px 0;">INSTALASI LABORATORIUM &bull; ' + escHtml(judulLaporan) + ' (DATASET UJI)</h4>' +
                '<p style="margin:2px 0 10px 0;">' + metaStr + ' | Dicetak: ' + stamp + '</p>';
        }
        var baseHref = getAppBaseHref();
        var logoProv = baseHref + 'assets/Lampung_logo.png';
        var logoRsj = baseHref + 'assets/logo_RSJ_Baru.png';
        var out = [];
        out.push('<table class="kop-table"><tr>');
        out.push('<td width="13%" align="center"><img src="' + escHtml(logoProv) + '" width="58" alt="Logo Lampung" /></td>');
        out.push('<td width="74%" align="center" style="line-height:1.35;">');
        out.push('<div style="font-size:11.5px;font-weight:bold;text-transform:uppercase;">PEMERINTAH PROVINSI LAMPUNG</div>');
        out.push('<div style="font-size:15px;font-weight:bold;text-transform:uppercase;color:#004d40;">RUMAH SAKIT JIWA DAERAH</div>');
        out.push('<div style="font-size:11.5px;font-weight:bold;text-transform:uppercase;color:#1e293b;">INSTALASI LABORATORIUM</div>');
        out.push('<div style="font-size:9.5px;color:#334155;">Jalan Raya Gedong Tataan Km. 13 Telp. (0721) 271170 / Fax. (0721) 271171 &mdash; Bandar Lampung</div>');
        out.push('</td><td width="13%" align="center"><img src="' + escHtml(logoRsj) + '" width="58" alt="Logo RSJD" /></td>');
        out.push('</tr></table><div class="kop-divider"></div>');
        out.push('<div class="doc-title">' + escHtml(judulLaporan) + '</div>');
        out.push('<table class="meta-box">');
        for (var i = 0; i < metaPairs.length; i += 2) {
            out.push('<tr>');
            out.push('<td width="15%"><strong>' + escHtml(metaPairs[i][0]) + '</strong></td><td width="35%">: ' + escHtml(metaPairs[i][1]) + '</td>');
            if (i + 1 < metaPairs.length) {
                out.push('<td width="15%"><strong>' + escHtml(metaPairs[i + 1][0]) + '</strong></td><td width="35%">: ' + escHtml(metaPairs[i + 1][1]) + '</td>');
            } else {
                out.push('<td width="15%"><strong>Dicetak Pada</strong></td><td width="35%">: ' + stamp + '</td>');
            }
            out.push('</tr>');
        }
        if (metaPairs.length % 2 === 0) {
            out.push('<tr><td><strong>Dicetak Pada</strong></td><td colspan="3">: ' + stamp + '</td></tr>');
        }
        out.push('</table>');
        return out.join('');
    }

    function renderTtdResmi(isExcel) {
        var now = new Date();
        var tglIndo = pad2(now.getDate()) + ' ' + BULAN_NAMES[now.getMonth() + 1] + ' ' + now.getFullYear();
        var tblAttr = isExcel ? ' style="margin-top:20px;width:100%;border:none;"' : ' class="ttd-box"';
        var tdAttr = isExcel ? ' style="border:none;text-align:center;vertical-align:top;"' : '';
        return '<table' + tblAttr + '><tr>' +
            '<td' + tdAttr + '>Mengetahui,<br/><strong>Kepala Instalasi Laboratorium<br/>RSJD Provinsi Lampung</strong><br/><br/><br/><br/>( ............................................................ )<br/>NIP. ..................................................</td>' +
            '<td' + tdAttr + '>Bandar Lampung, ' + escHtml(tglIndo) + '<br/>Petugas Pelapor,<br/><strong>Instalasi Laboratorium</strong><br/><br/><br/><br/>( ............................................................ )<br/>NIP. ..................................................</td>' +
            '</tr></table>';
    }

    function renderMatrixReportBlock(title, subtitle, matrix, headerBg, showPctRow, footnote) {
        var cols = matrix.columns || [];
        var grand = Number(matrix.grand_total || 0);
        var out = [];
        out.push('<div class="block-section"><div class="block-title">' + escHtml(title));
        if (subtitle) out.push('<span class="block-sub">&mdash; ' + escHtml(subtitle) + '</span>');
        out.push('</div><table class="tbl-resmi"><thead><tr>');
        out.push('<th style="background:' + headerBg + ';color:#fff;">' + escHtml(matrix.col_label || 'PERIODE') + '</th>');
        cols.forEach(function (c) { out.push('<th style="background:' + headerBg + ';color:#fff;">' + escHtml(c) + '</th>'); });
        out.push('<th style="background:#1e293b;color:#fff;">JUMLAH</th></tr></thead><tbody>');
        (matrix.rows || []).forEach(function (r) {
            out.push('<tr><td class="bold">' + escHtml(r.label) + '</td>');
            cols.forEach(function (c) { out.push('<td class="num">' + formatNumId((r.vals || {})[c]) + '</td>'); });
            out.push('<td class="num sum-col">' + formatNumId(r.jumlah) + '</td></tr>');
        });
        out.push('<tr class="total-row"><td>TOTAL</td>');
        cols.forEach(function (c) { out.push('<td class="num">' + formatNumId((matrix.totals || {})[c]) + '</td>'); });
        out.push('<td class="num">' + formatNumId(grand) + '</td></tr>');
        if (showPctRow) {
            out.push('<tr class="pct-row"><td>PERSENTASE (%)</td>');
            cols.forEach(function (c) { out.push('<td class="num">' + formatPctId((matrix.totals || {})[c], grand) + '</td>'); });
            out.push('<td class="num">' + (grand > 0 ? '100,0%' : '0,0%') + '</td></tr>');
        }
        out.push('</tbody></table>');
        if (footnote) out.push('<div class="note-igd">' + escHtml(footnote) + '</div>');
        out.push('</div>');
        return out.join('');
    }

    function buildTab1ReportHtml(dataset, params, rawSections, isExcel) {
        params = params || {};
        var allowed = ['total_kunjungan', 'pembiayaan', 'jenis_kelamin', 'kunj_kelamin', 'kunj_unit', 'register_detail'];
        var defSecs = ['total_kunjungan', 'pembiayaan', 'jenis_kelamin', 'kunj_kelamin', 'kunj_unit'];
        var sections = Array.isArray(rawSections) && rawSections.length
            ? rawSections.filter(function (s) { return allowed.indexOf(s) !== -1; })
            : parseReportSections(rawSections, allowed, defSecs);
        if (!sections.length) sections = defSecs;

        var res = filterTab1Rows(dataset, params);
        var period = res.period;
        var filtered = res.rows;
        var tsList = filtered.map(function (r) { return { ymd: r.ymd, hm: r.hm }; });
        var adaptive = buildAdaptiveBuckets(period, tsList, true);
        if (period.mode === 'semua' && adaptive.order.length) {
            var minY = adaptive.order[0], maxY = adaptive.order[adaptive.order.length - 1];
            period.period_label = (minY === maxY) ? ('Seluruh Periode (' + minY + ')') : ('Seluruh Periode (' + minY + ' - ' + maxY + ')');
        }

        function initBM(cols) {
            var rMap = {}, tots = {};
            cols.forEach(function (c) { tots[c] = 0; });
            adaptive.order.forEach(function (bk) {
                var vals = {};
                cols.forEach(function (c) { vals[c] = 0; });
                rMap[bk] = { label: adaptive.buckets[bk], vals: vals, jumlah: 0 };
            });
            return { col_label: adaptive.col_label, columns: cols, rowsMap: rMap, totals: tots, grand_total: 0 };
        }

        var mTotal = initBM(['SELESAI', 'BELUM', 'BATAL']);
        var mCb = initBM(['BAYAR', 'ASKES PNS DAERAH', 'NON PBI PEKERJA MANDIRI', 'PBI APBN', 'JAMKESDA', 'GRATIS/DLL']);
        var mJk = initBM(['LAKI-LAKI', 'PEREMPUAN']);
        var mKjk = initBM(['BARU LAKI-LAKI', 'LAMA LAKI-LAKI', 'BARU PEREMPUAN', 'LAMA PEREMPUAN']);
        var mUnit = initBM(['BARU RAJAL', 'LAMA RAJAL', 'BARU R. INAP', 'LAMA R. INAP']); // IGD tidak masuk laporan resmi
        var rSummary = {};

        for (var i = 0; i < filtered.length; i++) {
            var row = filtered[i];
            var bk = extractBucketKey(row.ymd, row.hm, adaptive.granularity);
            if (!mTotal.rowsMap[bk]) continue;

            var stKey = String(row.st || 'belum').toUpperCase();
            if (mTotal.totals.hasOwnProperty(stKey)) {
                mTotal.rowsMap[bk].vals[stKey]++; mTotal.rowsMap[bk].jumlah++;
                mTotal.totals[stKey]++; mTotal.grand_total++;
            }
            if (mCb.totals.hasOwnProperty(row.cb)) {
                mCb.rowsMap[bk].vals[row.cb]++; mCb.rowsMap[bk].jumlah++;
                mCb.totals[row.cb]++; mCb.grand_total++;
            }
            var isLaki = (row.jk === 'L');
            var jkCol = isLaki ? 'LAKI-LAKI' : 'PEREMPUAN';
            mJk.rowsMap[bk].vals[jkCol]++; mJk.rowsMap[bk].jumlah++;
            mJk.totals[jkCol]++; mJk.grand_total++;

            var isBaru = (Number(row.baru) === 1);
            var kjkCol = isLaki ? (isBaru ? 'BARU LAKI-LAKI' : 'LAMA LAKI-LAKI') : (isBaru ? 'BARU PEREMPUAN' : 'LAMA PEREMPUAN');
            mKjk.rowsMap[bk].vals[kjkCol]++; mKjk.rowsMap[bk].jumlah++;
            mKjk.totals[kjkCol]++; mKjk.grand_total++;

            if (Number(row.uid) === 1) {
                var uCol1 = isBaru ? 'BARU RAJAL' : 'LAMA RAJAL';
                mUnit.rowsMap[bk].vals[uCol1]++; mUnit.rowsMap[bk].jumlah++;
                mUnit.totals[uCol1]++; mUnit.grand_total++;
            } else if (Number(row.uid) === 2) {
                var uCol2 = isBaru ? 'BARU R. INAP' : 'LAMA R. INAP';
                mUnit.rowsMap[bk].vals[uCol2]++; mUnit.rowsMap[bk].jumlah++;
                mUnit.totals[uCol2]++; mUnit.grand_total++;
            }

            var uNm = row.unm || 'Lainnya';
            var rNm = row.rng || 'Tanpa Ruangan';
            var rk = uNm + '||' + rNm;
            if (!rSummary[rk]) rSummary[rk] = { unit: uNm, ruangan: rNm, selesai: 0, belum: 0, batal: 0, total: 0 };
            rSummary[rk][row.st]++; rSummary[rk].total++;
        }

        function finBM(m) {
            return { col_label: m.col_label, columns: m.columns, rows: adaptive.order.map(function (bk) { return m.rowsMap[bk]; }), totals: m.totals, grand_total: m.grand_total };
        }
        var ruanganList = Object.keys(rSummary).map(function (k) { return rSummary[k]; }).sort(function (a, b) { return b.total - a.total; });

        var meta = [
            ['Periode Laporan', period.period_label],
            ['Unit Pengirim', resolveUnitLabel(params.unit_asal || 'all')],
            ['Pembiayaan', (params.cara_bayar && params.cara_bayar !== 'all') ? params.cara_bayar : 'Semua Pembiayaan'],
            ['Status Kunjungan', (params.status_periksa && params.status_periksa !== 'all') ? String(params.status_periksa).toUpperCase() : 'Semua Status'],
            ['Total Kunjungan', formatNumId(filtered.length) + ' Kunjungan (Dataset Uji)']
        ];

        var out = [];
        out.push(renderReportDocStart('Laporan Kunjungan Laboratorium (Demo Uji)', isExcel, 'landscape'));
        out.push(renderKopResmi(isExcel, 'LAPORAN KUNJUNGAN PELAYANAN LABORATORIUM', meta));

        var secNo = 1;
        sections.forEach(function (sec) {
            if (sec === 'total_kunjungan') {
                out.push(renderMatrixReportBlock((secNo++) + '. LAPORAN TOTAL KUNJUNGAN LABORATORIUM', period.period_label, finBM(mTotal), '#1e3a8a', true, ''));
                if (ruanganList.length) {
                    out.push('<div class="block-section"><div class="block-title">RINGKASAN KUNJUNGAN PER UNIT &amp; RUANGAN PENGIRIM <span class="block-sub">&mdash; ' + escHtml(period.period_label) + '</span></div>');
                    out.push('<table class="tbl-resmi"><thead><tr><th style="background:#334155;color:#fff;" width="35">NO</th><th style="background:#334155;color:#fff;">UNIT PENGIRIM</th><th style="background:#334155;color:#fff;">RUANGAN / POLIKLINIK</th><th style="background:#15803d;color:#fff;">SELESAI</th><th style="background:#d97706;color:#fff;">BELUM</th><th style="background:#dc2626;color:#fff;">BATAL</th><th style="background:#0f172a;color:#fff;">TOTAL</th></tr></thead><tbody>');
                    var tS = 0, tBl = 0, tBt = 0, tAll = 0;
                    ruanganList.forEach(function (rg, rIdx) {
                        tS += rg.selesai; tBl += rg.belum; tBt += rg.batal; tAll += rg.total;
                        out.push('<tr><td class="text-center">' + (rIdx + 1) + '</td><td>' + escHtml(rg.unit) + '</td><td class="bold">' + escHtml(rg.ruangan) + '</td><td class="num">' + formatNumId(rg.selesai) + '</td><td class="num">' + formatNumId(rg.belum) + '</td><td class="num">' + formatNumId(rg.batal) + '</td><td class="num sum-col">' + formatNumId(rg.total) + '</td></tr>');
                    });
                    out.push('<tr class="total-row"><td colspan="3" class="text-center">TOTAL</td><td class="num">' + formatNumId(tS) + '</td><td class="num">' + formatNumId(tBl) + '</td><td class="num">' + formatNumId(tBt) + '</td><td class="num">' + formatNumId(tAll) + '</td></tr></tbody></table></div>');
                }
            } else if (sec === 'pembiayaan') {
                out.push(renderMatrixReportBlock((secNo++) + '. DATA KUNJUNGAN LABORATORIUM BERDASARKAN JENIS PEMBIAYAAN', '6 Kategori Sheet LAB • ' + period.period_label, finBM(mCb), '#1D4ED8', true, ''));
            } else if (sec === 'jenis_kelamin') {
                out.push(renderMatrixReportBlock((secNo++) + '. DATA KUNJUNGAN LABORATORIUM BERDASARKAN JENIS KELAMIN', period.period_label, finBM(mJk), '#15803D', true, ''));
            } else if (sec === 'kunj_kelamin') {
                out.push(renderMatrixReportBlock((secNo++) + '. DATA KUNJUNGAN BERDASARKAN JENIS KUNJUNGAN (BARU / LAMA) × JENIS KELAMIN', period.period_label, finBM(mKjk), '#0F766E', true, ''));
            } else if (sec === 'kunj_unit') {
                out.push(renderMatrixReportBlock((secNo++) + '. DATA KUNJUNGAN BERDASARKAN JENIS KUNJUNGAN × UNIT LAYANAN (RAWAT JALAN & RAWAT INAP)', period.period_label, finBM(mUnit), '#0369A1', true, 'Catatan: Sesuai format tabel laporan resmi RSJD (Sheet LAB), rincian Jenis Kunjungan x Unit Layanan hanya memuat Rawat Jalan dan Rawat Inap (IGD tidak disertakan dalam tabel laporan, tetap tampil pada grafik & tabel web).'));
            } else if (sec === 'register_detail') {
                out.push('<div class="block-section"><div class="block-title">' + (secNo++) + '. DAFTAR DETAIL / BUKU REGISTER KUNJUNGAN PASIEN LABORATORIUM (UJI) <span class="block-sub">&mdash; ' + escHtml(period.period_label) + '</span></div>');
                out.push('<table class="tbl-resmi"><thead><tr><th style="background:#003366;color:#fff;">No</th><th style="background:#003366;color:#fff;">Tgl &amp; Jam Request</th><th style="background:#003366;color:#fff;">No Periksa</th><th style="background:#003366;color:#fff;">No Antrian</th><th style="background:#003366;color:#fff;">No Reg (Uji)</th><th style="background:#003366;color:#fff;">No RM (Uji)</th><th style="background:#003366;color:#fff;">Nama Pasien (Uji)</th><th style="background:#003366;color:#fff;">JK</th><th style="background:#003366;color:#fff;">Umur</th><th style="background:#003366;color:#fff;">Unit / Ruangan</th><th style="background:#003366;color:#fff;">Kategori Pembiayaan</th><th style="background:#003366;color:#fff;">Dokter Pengirim (Uji)</th><th style="background:#003366;color:#fff;">Dokter PJ Lab (Uji)</th><th style="background:#003366;color:#fff;">Layanan &amp; Pemeriksaan</th><th style="background:#003366;color:#fff;">Status</th><th style="background:#003366;color:#fff;">Keterangan Tahap</th></tr></thead><tbody>');
                for (var idx = 0; idx < filtered.length; idx++) {
                    var rw = filtered[idx];
                    var items = Array.isArray(rw.items) ? rw.items.map(function (l) { return l + ' (' + detectSpesimenNama(l) + ')'; }).join(', ') : '-';
                    var stLbl = (rw.st === 'selesai') ? 'SELESAI' : ((rw.st === 'batal') ? 'BATAL' : 'BELUM');
                    out.push('<tr><td class="text-center">' + (idx + 1) + '</td>');
                    out.push('<td class="text-center">' + formatDmy(rw.ymd) + ' ' + escHtml(rw.hm) + '</td>');
                    out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(rw.np || '-') + '</td>');
                    out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(rw.id) + '</td>');
                    out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(rw.reg || '-') + '</td>');
                    out.push('<td x:str class="str text-center" style="mso-number-format:\'\\@\';">' + escHtml(rw.rm || '-') + '</td>');
                    out.push('<td>' + escHtml(rw.nm) + '</td><td class="text-center">' + escHtml(rw.jk) + '</td><td class="text-center">' + escHtml(rw.umur || '-') + '</td>');
                    out.push('<td>' + escHtml(rw.unm + ' / ' + rw.rng) + '</td><td>' + escHtml(rw.cb) + '</td>');
                    out.push('<td>' + escHtml(rw.dpeng || '-') + '</td><td>' + escHtml(rw.dpj || '-') + '</td>');
                    out.push('<td>' + escHtml(items || '-') + '</td><td class="text-center">' + stLbl + '</td><td>' + escHtml(rw.sub) + '</td></tr>');
                }
                out.push('</tbody></table></div>');
            }
        });

        out.push(renderTtdResmi(isExcel));
        out.push(isExcel ? '</body></html>' : '</div></body></html>');
        return out.join('');
    }

    function buildTab2ReportHtml(dataset, params, rawSections, isExcel) {
        var allowed = ['top_pemeriksaan', 'kategori_pemeriksaan', 'kegiatan_unit', 'matriks_pemeriksaan', 'matriks_kegiatan'];
        var defSecs = ['top_pemeriksaan', 'kategori_pemeriksaan', 'kegiatan_unit'];
        var sections = Array.isArray(rawSections) && rawSections.length
            ? rawSections.filter(function (s) { return allowed.indexOf(s) !== -1; })
            : parseReportSections(rawSections, allowed, defSecs);
        if (!sections.length) sections = defSecs;

        var data = queryTab2Pemeriksaan(dataset, params);
        var p = data.period, sum = data.summary;
        var meta = [
            ['Periode Laporan', p.period_label],
            ['Unit Pengirim', resolveUnitLabel((params && params.unit_asal) || 'all')],
            ['Status Kunjungan', (params && params.status_periksa && params.status_periksa !== 'all') ? String(params.status_periksa).toUpperCase() : 'Semua Status'],
            ['Total Order Layanan', formatNumId(sum.total_item_pemeriksaan) + ' Item'],
            ['Total Parameter Uji', formatNumId(sum.total_parameter_kegiatan) + ' Parameter']
        ];

        var out = [];
        out.push(renderReportDocStart('Laporan Pemeriksaan & Kegiatan Laboratorium (Demo Uji)', isExcel, 'landscape'));
        out.push(renderKopResmi(isExcel, 'LAPORAN PEMERIKSAAN & KEGIATAN LABORATORIUM', meta));

        var secNo = 1;
        sections.forEach(function (sec) {
            if (sec === 'top_pemeriksaan') {
                out.push('<div class="block-section"><div class="block-title">' + (secNo++) + '. REKAPITULASI JENIS PEMERIKSAAN LABORATORIUM (URUT TERBANYAK) <span class="block-sub">&mdash; ' + escHtml(p.period_label) + '</span></div>');
                out.push('<table class="tbl-resmi"><thead><tr><th style="background:#5B4B8A;color:#fff;" width="35">NO</th><th style="background:#5B4B8A;color:#fff;">NAMA PEMERIKSAAN / LAYANAN</th><th style="background:#5B4B8A;color:#fff;" width="75">SPESIMEN</th><th style="background:#5B4B8A;color:#fff;" width="90">RAWAT JALAN</th><th style="background:#5B4B8A;color:#fff;" width="90">RAWAT INAP</th><th style="background:#1e293b;color:#fff;" width="90">JUMLAH</th><th style="background:#1e293b;color:#fff;" width="70">%</th></tr></thead><tbody>');
                var tRj = 0, tRn = 0, tAll = 0;
                data.tables.top_pemeriksaan.forEach(function (rw) { tRj += rw.rajal; tRn += rw.ranap; tAll += (rw.rajal + rw.ranap); });
                data.tables.top_pemeriksaan.forEach(function (rw, idx) {
                    var tot = rw.rajal + rw.ranap;
                    out.push('<tr><td class="text-center">' + (idx + 1) + '</td><td class="bold">' + escHtml(rw.nama) + '</td><td class="text-center">' + escHtml(rw.spesimen) + '</td><td class="num">' + formatNumId(rw.rajal) + '</td><td class="num">' + formatNumId(rw.ranap) + '</td><td class="num sum-col">' + formatNumId(tot) + '</td><td class="num">' + formatPctId(tot, tAll) + '</td></tr>');
                });
                out.push('<tr class="total-row"><td colspan="3" class="text-center">TOTAL (RAWAT JALAN + RAWAT INAP)</td><td class="num">' + formatNumId(tRj) + '</td><td class="num">' + formatNumId(tRn) + '</td><td class="num">' + formatNumId(tAll) + '</td><td class="num">' + (tAll > 0 ? '100,0%' : '0,0%') + '</td></tr></tbody></table>');
                out.push('<div class="note-igd">Catatan: Sesuai format baku laporan RSJD (Sheet LAB), rincian unit pada laporan resmi hanya mencakup Rawat Jalan dan Rawat Inap (data IGD tetap tampil pada tampilan web).</div></div>');
            } else if (sec === 'kategori_pemeriksaan') {
                out.push('<div class="block-section"><div class="block-title">' + (secNo++) + '. REKAPITULASI 24 KATEGORI PEMERIKSAAN (SHEET LAB) &times; UNIT LAYANAN <span class="block-sub">&mdash; ' + escHtml(p.period_label) + '</span></div>');
                out.push('<table class="tbl-resmi"><thead><tr><th style="background:#4338ca;color:#fff;" width="35">NO</th><th style="background:#4338ca;color:#fff;">KATEGORI PEMERIKSAAN</th><th style="background:#4338ca;color:#fff;" width="100">RAWAT JALAN</th><th style="background:#4338ca;color:#fff;" width="100">RAWAT INAP</th><th style="background:#1e293b;color:#fff;" width="100">JUMLAH</th><th style="background:#1e293b;color:#fff;" width="75">%</th></tr></thead><tbody>');
                var kRj = 0, kRn = 0, kAll = 0;
                data.tables.kategori_pem.forEach(function (rw) { kRj += rw.rajal; kRn += rw.ranap; kAll += (rw.rajal + rw.ranap); });
                data.tables.kategori_pem.forEach(function (rw, idx) {
                    var tot = rw.rajal + rw.ranap;
                    out.push('<tr><td class="text-center">' + (idx + 1) + '</td><td class="bold">' + escHtml(rw.kategori) + '</td><td class="num">' + formatNumId(rw.rajal) + '</td><td class="num">' + formatNumId(rw.ranap) + '</td><td class="num sum-col">' + formatNumId(tot) + '</td><td class="num">' + formatPctId(tot, kAll) + '</td></tr>');
                });
                out.push('<tr class="total-row"><td colspan="2" class="text-center">TOTAL</td><td class="num">' + formatNumId(kRj) + '</td><td class="num">' + formatNumId(kRn) + '</td><td class="num">' + formatNumId(kAll) + '</td><td class="num">' + (kAll > 0 ? '100,0%' : '0,0%') + '</td></tr></tbody></table>');
                out.push('<div class="note-igd">Catatan: Kolom unit mengikuti format resmi RSJD (Rawat Jalan &amp; Rawat Inap; IGD tidak dimasukkan ke laporan).</div></div>');
            } else if (sec === 'kegiatan_unit') {
                out.push('<div class="block-section"><div class="block-title">' + (secNo++) + '. REKAPITULASI JENIS KEGIATAN / PARAMETER UJI &times; UNIT LAYANAN <span class="block-sub">&mdash; ' + escHtml(p.period_label) + '</span></div>');
                out.push('<table class="tbl-resmi"><thead><tr><th style="background:#C2410C;color:#fff;" width="35">NO</th><th style="background:#C2410C;color:#fff;">KELOMPOK</th><th style="background:#C2410C;color:#fff;">PARAMETER KEGIATAN</th><th style="background:#C2410C;color:#fff;" width="100">RAWAT JALAN</th><th style="background:#C2410C;color:#fff;" width="100">RAWAT INAP</th><th style="background:#1e293b;color:#fff;" width="100">JUMLAH</th><th style="background:#1e293b;color:#fff;" width="75">%</th></tr></thead><tbody>');
                var gRj = 0, gRn = 0, gAll = 0;
                data.tables.kegiatan.forEach(function (rw) { gRj += rw.rajal; gRn += rw.ranap; gAll += (rw.rajal + rw.ranap); });
                data.tables.kegiatan.forEach(function (rw, idx) {
                    var tot = rw.rajal + rw.ranap;
                    out.push('<tr><td class="text-center">' + (idx + 1) + '</td><td>' + escHtml(rw.kelompok) + '</td><td class="bold">' + escHtml(rw.parameter) + '</td><td class="num">' + formatNumId(rw.rajal) + '</td><td class="num">' + formatNumId(rw.ranap) + '</td><td class="num sum-col">' + formatNumId(tot) + '</td><td class="num">' + formatPctId(tot, gAll) + '</td></tr>');
                });
                out.push('<tr class="total-row"><td colspan="3" class="text-center">TOTAL</td><td class="num">' + formatNumId(gRj) + '</td><td class="num">' + formatNumId(gRn) + '</td><td class="num">' + formatNumId(gAll) + '</td><td class="num">' + (gAll > 0 ? '100,0%' : '0,0%') + '</td></tr></tbody></table>');
                out.push('<div class="note-igd">Catatan: Kolom unit mengikuti format resmi RSJD (Rawat Jalan &amp; Rawat Inap; IGD tidak dimasukkan ke laporan).</div></div>');
            } else if (sec === 'matriks_pemeriksaan') {
                out.push(renderMatrixReportBlock((secNo++) + '. MATRIKS WAKTU JENIS PEMERIKSAAN (24 KATEGORI SHEET LAB)', p.period_label, data.matrices.pemeriksaan, '#5B4B8A', false, ''));
            } else if (sec === 'matriks_kegiatan') {
                out.push(renderMatrixReportBlock((secNo++) + '. MATRIKS WAKTU JENIS KEGIATAN (20 PARAMETER UJI)', p.period_label, data.matrices.kegiatan, '#C2410C', false, ''));
            }
        });

        out.push(renderTtdResmi(isExcel));
        out.push(isExcel ? '</body></html>' : '</div></body></html>');
        return out.join('');
    }

    function buildTab3TatPrintHtml(dataset, params) {
        var res = queryTab2(dataset, params || {});
        var sum = res.summary, rows = res.raw_rows || [];
        var cntSel = Number(sum.cnt_memenuhi || 0) + Number(sum.cnt_melebihi || 0);
        var meta = [
            ['Periode Evaluasi', formatDmy(res.s1) + ' s/d ' + formatDmy(res.s2)],
            ['Unit Pengirim', resolveUnitLabel((params && params.unit_asal) || 'all')],
            ['Total Order', formatNumId(rows.length) + ' Pemeriksaan (Dataset Uji)'],
            ['Rata-rata TAT', sum.avg_tat_menit + ' Menit (Capaian SPM <= 60 mnt: ' + sum.pct_spm + '%)']
        ];

        var out = [];
        out.push(renderReportDocStart('Laporan Evaluasi Waktu Tunggu (TAT / SPM) Demo Uji', false, 'landscape'));
        out.push(renderKopResmi(false, 'LAPORAN EVALUASI WAKTU PELAYANAN (TURN AROUND TIME / SPM <= 60 MENIT)', meta));

        out.push('<div class="block-section"><div class="block-title">1. RINGKASAN KEPATUHAN STANDAR PELAYANAN MINIMAL (SPM &le; 60 MENIT)</div>');
        out.push('<table class="tbl-resmi"><thead><tr><th style="background:#0f766e;color:#fff;">TOTAL DIEVALUASI</th><th style="background:#0f766e;color:#fff;">SELESAI VALIDASI</th><th style="background:#16a34a;color:#fff;">MEMENUHI SPM (&le; 60 MNT)</th><th style="background:#dc2626;color:#fff;">MELEBIHI SPM (&gt; 60 MNT)</th><th style="background:#d97706;color:#fff;">DALAM PROSES</th><th style="background:#1e293b;color:#fff;">RATA-RATA TAT</th><th style="background:#1e293b;color:#fff;">% CAPAIAN SPM</th></tr></thead>');
        out.push('<tbody><tr><td class="text-center bold">' + formatNumId(rows.length) + '</td><td class="text-center bold">' + formatNumId(cntSel) + '</td><td class="text-center bold">' + formatNumId(sum.cnt_memenuhi) + '</td><td class="text-center bold">' + formatNumId(sum.cnt_melebihi) + '</td><td class="text-center bold">' + formatNumId(sum.cnt_proses) + '</td><td class="text-center bold">' + sum.avg_tat_menit + ' mnt</td><td class="text-center sum-col">' + sum.pct_spm + '%</td></tr></tbody></table></div>');

        out.push('<div class="block-section"><div class="block-title">2. RINCIAN WAKTU TUNGGU PER PEMERIKSAAN (T1 - T5)</div>');
        out.push('<table class="tbl-resmi"><thead><tr><th style="background:#0d9488;color:#fff;" width="30">No</th><th style="background:#0d9488;color:#fff;" width="72">Tanggal</th><th style="background:#0d9488;color:#fff;" width="95">No Periksa</th><th style="background:#0d9488;color:#fff;" width="75">No RM (Uji)</th><th style="background:#0d9488;color:#fff;">Nama Pasien (Uji)</th><th style="background:#0d9488;color:#fff;">Unit / Ruangan</th><th style="background:#0d9488;color:#fff;" width="52">T1 Order</th><th style="background:#0d9488;color:#fff;" width="58">T2 Sampling</th><th style="background:#0d9488;color:#fff;" width="52">T4 Alat</th><th style="background:#0d9488;color:#fff;" width="58">T5 Selesai</th><th style="background:#0d9488;color:#fff;" width="65">Durasi</th><th style="background:#0d9488;color:#fff;" width="120">Evaluasi SPM</th></tr></thead><tbody>');
        rows.forEach(function (r, idx) {
            var spmLbl = (r.spm === 'memenuhi') ? 'Memenuhi SPM (<= 60 mnt)' : ((r.spm === 'melebihi') ? 'Melebihi SPM (> 60 mnt)' : 'Dalam Pengerjaan');
            out.push('<tr><td class="text-center">' + (idx + 1) + '</td><td class="text-center">' + formatDmy(r.ymd) + '</td><td class="text-center">' + escHtml(r.np) + '</td><td class="text-center">' + escHtml(r.rm) + '</td><td>' + escHtml(r.nm) + '</td><td>' + escHtml(r.unm + ' / ' + r.rng) + '</td><td class="text-center">' + escHtml(r.t1) + '</td><td class="text-center">' + escHtml(r.t2) + '</td><td class="text-center">' + escHtml(r.t4) + '</td><td class="text-center">' + escHtml(r.t5) + '</td><td class="num">' + (r.dur !== null && r.dur !== undefined ? (r.dur + ' mnt') : '-') + '</td><td class="text-center">' + spmLbl + '</td></tr>');
        });
        out.push('</tbody></table></div>');
        out.push(renderTtdResmi(false));
        out.push('</div></body></html>');
        return out.join('');
    }

    function exportTab1SelectedExcel(dataset, params, sections) {
        var period = resolvePeriodRange(params.mode_periode, params.tanggal, params.tgl_awal, params.tgl_akhir, params.bulan, params.tahun);
        var fname = 'Laporan_Kunjungan_Lab_DEMO_' + period.start_date.replace(/-/g, '') + '_' + period.end_date.replace(/-/g, '') + '.xls';
        downloadXlsBlob(fname, buildTab1ReportHtml(dataset, params, sections, true));
    }

    function exportTab2SelectedExcel(dataset, params, sections) {
        var period = resolvePeriodRange(params.mode_periode, params.tanggal, params.tgl_awal, params.tgl_akhir, params.bulan, params.tahun);
        var fname = 'Pemeriksaan_Kegiatan_Lab_DEMO_' + period.start_date.replace(/-/g, '') + '_' + period.end_date.replace(/-/g, '') + '.xls';
        downloadXlsBlob(fname, buildTab2ReportHtml(dataset, params, sections, true));
    }

    function openPrintPreviewWindow(html) {
        var w = global.open('', '_blank');
        if (!w) {
            global.alert('Pop-up diblokir oleh browser. Mohon izinkan pop-up untuk membuka Pratinjau Cetak Resmi.');
            return false;
        }
        w.document.open();
        w.document.write(html);
        w.document.close();
        return true;
    }

    global.SimrsLabDemoEngine = {
        decryptDemoDataset: decryptDemoDataset,
        queryTab1: queryTab1,
        queryTab2: queryTab2,
        queryTab2Pemeriksaan: queryTab2Pemeriksaan,
        queryTab3: queryTab3,
        buildTab1ReportHtml: buildTab1ReportHtml,
        buildTab2ReportHtml: buildTab2ReportHtml,
        buildTab3TatPrintHtml: buildTab3TatPrintHtml,
        exportTab1Excel: exportTab1Excel,
        exportTab1SelectedExcel: exportTab1SelectedExcel,
        exportTab2Excel: exportTab2Excel,
        exportTab2SelectedExcel: exportTab2SelectedExcel,
        downloadXlsBlob: downloadXlsBlob,
        openPrintPreviewWindow: openPrintPreviewWindow
    };
})(window);
