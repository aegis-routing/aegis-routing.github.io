#!/bin/sh
# Isolated POSIX sandbox E2E test harness for scripts/aegis-xkeen-setup.sh.
# Runs 100% in a temporary directory; never touches /opt, /tmp/.xkeen, or LAN routers.
set -eu

REPO_ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
SETUP_SCRIPT="${REPO_ROOT}/scripts/aegis-xkeen-setup.sh"

PASS_COUNT=0
FAIL_COUNT=0

SANDBOX_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/aegis-xk-test.XXXXXX")"
cleanup_all() {
    # Stop any leftover watchdog pids inside sandbox temp dirs
    find "$SANDBOX_ROOT" -name '.aegis-canary.pid' 2>/dev/null | while IFS= read -r _pf; do
        _p="$(cat "$_pf" 2>/dev/null || true)"
        case "$_p" in
            *[!0-9]*|"") ;;
            *) kill -9 "$_p" 2>/dev/null || true ;;
        esac
    done
    rm -rf "$SANDBOX_ROOT" 2>/dev/null || true
}
trap 'cleanup_all' EXIT HUP INT TERM

pass() {
    PASS_COUNT=$((PASS_COUNT + 1))
    printf 'PASS [%02d]: %s\n' "$PASS_COUNT" "$*"
}

fail() {
    FAIL_COUNT=$((FAIL_COUNT + 1))
    printf 'FAIL: %s\n' "$*" >&2
    exit 1
}

assert_eq() {
    if [ "$1" != "$2" ]; then
        fail "$3 (expected='$2', got='$1')"
    fi
}

assert_file_contains() {
    if ! grep -Fq "$2" "$1" 2>/dev/null; then
        printf -- '--- FILE %s ---\n' "$1" >&2
        cat "$1" >&2 || true
        printf -- '--- END ---\n' >&2
        fail "$3 (missing '$2' in $1)"
    fi
}

assert_file_not_contains() {
    if grep -Fq "$2" "$1" 2>/dev/null; then
        fail "$3 (unexpected '$2' found in $1)"
    fi
}

sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{print tolower($1)}'
    else
        shasum -a 256 "$1" | awk '{print tolower($1)}'
    fi
}

mode_str() {
    # shellcheck disable=SC2012
    ls -ld "$1" 2>/dev/null | awk '{print $1}' | cut -c1-10
}

# Build a valid #AEGIS1: bundle file from a JSON payload file
# Args: <json_file> <out_bundle_file> [V1|V1+GZ]
make_bundle() {
    _mb_json="$1"
    _mb_out="$2"
    _mb_fmt="${3:-V1}"
    _mb_b64="${_mb_out}.b64raw"
    if [ "$_mb_fmt" = "V1+GZ" ]; then
        gzip -c "$_mb_json" | base64 | tr -d '\r\n' > "$_mb_b64"
    else
        base64 < "$_mb_json" | tr -d '\r\n' > "$_mb_b64"
    fi
    _mb_sha="$(sha256_of "$_mb_b64")"
    {
        printf '#AEGIS1:---BEGIN AEGIS XKEEN %s---\n' "$_mb_fmt"
        { cat "$_mb_b64"; printf '\n'; } | fold -w 64 | sed 's/^/#AEGIS1:/'
        printf '#AEGIS1:---SHA256:%s---\n' "$_mb_sha"
        printf '#AEGIS1:---END AEGIS---\n'
    } > "$_mb_out"
    rm -f "$_mb_b64"
}

# Create standard payload JSON with configurable options
# Args: <out_json> <scope> <inbound> <multi_key:0|1>
make_payload_json() {
    _mp_out="$1"
    _mp_scope="${2:-device}"
    _mp_inb="${3:-hybrid}"
    _mp_multi="${4:-0}"

    _mp_outbounds='{"outbounds":[{"tag":"proxy","protocol":"vless","settings":{"vnext":[{"address":"203.0.113.77","port":443,"users":[{"id":"11111111-2222-3333-4444-555555555555","encryption":"none"}]}]},"streamSettings":{"network":"xhttp","security":"reality","realitySettings":{"serverName":"example.org","publicKey":"TEST_PUBKEY_SECRET_XYZ987","shortId":"deadbeef","spiderX":"/secret-spider-path"},"xhttpSettings":{"path":"/secret-xhttp-path"}}},{"tag":"direct","protocol":"freedom"},{"tag":"block","protocol":"blackhole"}]}'
    _mp_inbounds='{"inbounds":[{"tag":"redirect","port":1181,"protocol":"tunnel"},{"tag":"tproxy","port":1181,"protocol":"tunnel"}]}'
    _mp_routing='{"routing":{"domainStrategy":"IPIfNonMatch","rules":[{"type":"field","domain":["ext:aegis-site.dat:YANDEX"],"outboundTag":"direct"},{"type":"field","ip":["ext:aegis-ip.dat:YANDEX"],"outboundTag":"direct"},{"type":"field","inboundTag":["redirect","tproxy"],"outboundTag":"proxy"}]}}'
    _mp_dns='{"dns":{"servers":["1.1.1.1"]}}'
    _mp_xkeen='{"xkeen":{"retries_download":3,"retry_delay_download":5,"xray":{"geofile_update":true,"geodata":[{"file":"aegis-ip.dat","url":"https://mock.aegis.test/xray/aegis-ip.dat"},{"file":"aegis-site.dat","url":"https://mock.aegis.test/xray/aegis-site.dat"}]}}}'
    _mp_upd='#!/bin/sh
echo "mock aegis-xkeen-update"
'
    _mp_obs='{"observatory":{"subjectSelector":["proxy-"],"probeUrl":"https://www.gstatic.com/generate_204"}}'

    if [ "$_mp_multi" = "1" ]; then
        jq -n \
            --arg scope "$_mp_scope" \
            --arg inbound "$_mp_inb" \
            --arg f00 "$_mp_obs" \
            --arg f02 "$_mp_dns" \
            --arg f03 "$_mp_inbounds" \
            --arg f04 "$_mp_outbounds" \
            --arg f05 "$_mp_routing" \
            --arg fxk "$_mp_xkeen" \
            --arg fup "$_mp_upd" \
            '{
                v: 1,
                mode: "lazy",
                scope: $scope,
                inbound: $inbound,
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: true,
                needIpDat: true,
                cron: "17 4 * * *",
                files: {
                    "00_observatory.json": $f00,
                    "02_dns.json": $f02,
                    "03_inbounds.json": $f03,
                    "04_outbounds.json": $f04,
                    "05_routing.json": $f05,
                    "xkeen.json": $fxk,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mp_out"
    else
        jq -n \
            --arg scope "$_mp_scope" \
            --arg inbound "$_mp_inb" \
            --arg f02 "$_mp_dns" \
            --arg f03 "$_mp_inbounds" \
            --arg f04 "$_mp_outbounds" \
            --arg f05 "$_mp_routing" \
            --arg fxk "$_mp_xkeen" \
            --arg fup "$_mp_upd" \
            '{
                v: 1,
                mode: "lazy",
                scope: $scope,
                inbound: $inbound,
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: true,
                needIpDat: true,
                cron: "17 4 * * *",
                files: {
                    "02_dns.json": $f02,
                    "03_inbounds.json": $f03,
                    "04_outbounds.json": $f04,
                    "05_routing.json": $f05,
                    "xkeen.json": $fxk,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mp_out"
    fi
}

# Create a fresh isolated router sandbox case directory
# Sets: CASE_DIR, S_OPT, S_TMP, S_BIN, S_STATE, S_LOG, S_PROC, S_SYS
setup_sandbox() {
    _ss_name="$1"
    CASE_DIR="${SANDBOX_ROOT}/${_ss_name}"
    S_OPT="${CASE_DIR}/opt"
    S_TMP="${CASE_DIR}/tmp"
    S_BIN="${CASE_DIR}/bin"
    S_STATE="${CASE_DIR}/state"
    S_LOG="${CASE_DIR}/log"
    S_PROC="${CASE_DIR}/proc"
    S_SYS="${CASE_DIR}/sysroot"

    mkdir -p \
        "${S_OPT}/bin" "${S_OPT}/sbin" "${S_OPT}/etc/ssl/certs" \
        "${S_OPT}/etc/xkeen" "${S_OPT}/etc/xray/configs" "${S_OPT}/etc/xray/dat" \
        "${S_OPT}/etc/init.d" "${S_OPT}/etc/ndm/netfilter.d" "${S_OPT}/etc/ndm/schedule.d" \
        "${S_OPT}/var/log/xray" "${S_OPT}/var/spool/cron/crontabs" \
        "$S_TMP" "$S_BIN" "$S_STATE" "$S_LOG" \
        "${S_PROC}/net" "${S_SYS}/lib/modules/4.9-ndm-5"

    # Default CA bundle marker
    printf 'MOCK-CA-BUNDLE\n' > "${S_OPT}/etc/ssl/certs/ca-certificates.crt"

    # Default proc files
    cat > "${S_PROC}/meminfo" <<'EOF'
MemTotal:         262144 kB
MemFree:          120000 kB
MemAvailable:     150000 kB
SwapTotal:             0 kB
EOF
    cat > "${S_PROC}/mounts" <<EOF
/dev/root / squashfs ro 0 0
/dev/sda1 ${S_OPT} ext4 rw,noatime 0 0
tmpfs ${S_TMP} tmpfs rw 0 0
EOF
    printf '4.9-ndm-5\n' > "${S_PROC}/osrelease"
    printf 'comment\nsocket\nmultiport\ndscp\n' > "${S_PROC}/net/ip_tables_matches"
    printf 'TPROXY\nREDIRECT\n' > "${S_PROC}/net/ip_tables_targets"

    # Default kernel modules on flash
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_comment.ko"
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_TPROXY.ko"
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_socket.ko"

    # Default mock state
    printf '5.2.1\n' > "${S_STATE}/ndms_release"
    printf 'SUPER_SECRET_RCI_TOKEN_999\n' > "${S_STATE}/expected_rci_token"
    printf '1\n' > "${S_STATE}/require_rci_token"
    printf 'default via 100.64.0.1 dev eth3\n' > "${S_STATE}/policy_route"
    printf '0\n' > "${S_STATE}/probe_fail"
    printf '0\n' > "${S_STATE}/dirty_stop"
    printf '0\n' > "${S_STATE}/xray_running"
    printf '{}\n' > "${S_STATE}/policies.json"
    printf '{"ISP":{"id":"ISP","interface-name":"eth3","global":true,"connected":"yes","defaultgw":true},"Bridge0":{"id":"Bridge0","global":false,"connected":"yes"}}\n' > "${S_STATE}/interfaces.json"
    printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":""}]}\n' > "${S_STATE}/hotspot.json"
    printf 'opkg initrc /opt/etc/init.d/rc.unslung\n' > "${S_STATE}/running_config"
    printf 'xt_comment 16384 0\nxt_TPROXY 16384 0\nxt_socket 16384 0\n' > "${S_STATE}/lsmod"
    : > "${S_STATE}/ss"

    # Mock remote artifacts (aegis-ip.dat, aegis-site.dat, xkeen.tar.gz)
    mkdir -p "${S_STATE}/remote"
    printf 'MOCK-AEGIS-IP-DAT-V1\n' > "${S_STATE}/remote/aegis-ip.dat"
    sha256_of "${S_STATE}/remote/aegis-ip.dat" > "${S_STATE}/remote/aegis-ip.dat.sha256"
    printf 'MOCK-AEGIS-SITE-DAT-V1\n' > "${S_STATE}/remote/aegis-site.dat"
    sha256_of "${S_STATE}/remote/aegis-site.dat" > "${S_STATE}/remote/aegis-site.dat.sha256"

    # Mock xkeen.tar.gz containing xkeen script + _xkeen/ directory
    _tar_src="${S_STATE}/tar_src"
    mkdir -p "${_tar_src}/_xkeen"
    printf 'mock_module=1\n' > "${_tar_src}/_xkeen/01_info.sh"
    write_mock_xkeen "${_tar_src}/xkeen"
    tar -czf "${S_STATE}/remote/xkeen.tar.gz" -C "$_tar_src" xkeen _xkeen
    sha256_of "${S_STATE}/remote/xkeen.tar.gz" > "${S_STATE}/remote/xkeen.tar.gz.sha256"

    # Install init scripts + preinstalled xkeen/xray (individual tests may remove them)
    cat > "${S_OPT}/etc/init.d/rc.unslung" <<'EOF'
#!/bin/sh
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/rc.unslung"

    cat > "${S_OPT}/etc/init.d/S05xkeen" <<'EOF'
#!/bin/sh
start_auto="off"
init_delay="10"
start_delay="20"
name_client="xray"
proxy_dns="off"
echo "S05xkeen $*" >> "${MOCK_LOG}/s05xkeen.log"
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/S05xkeen"

    cat > "${S_OPT}/etc/init.d/S05crond" <<'EOF'
#!/bin/sh
echo "S05crond $*" >> "${MOCK_LOG}/s05crond.log"
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/S05crond"

    write_mock_xkeen "${S_OPT}/sbin/xkeen"
    write_mock_xray "${S_OPT}/sbin/xray"
    write_mock_bins
}

write_mock_xkeen() {
    _wmx="$1"
    cat > "$_wmx" <<'EOF'
#!/bin/sh
set -u
echo "FG=${XKEEN_FOREGROUND:-0} $*" >> "${MOCK_LOG}/xkeen.log"
case "${1:-}" in
    -i)
        # Auto-install mock: create xray binary and S05xkeen
        cp -p "${MOCK_STATE}/mock_xray_tpl" "${AEGIS_OPT}/sbin/xray"
        chmod 755 "${AEGIS_OPT}/sbin/xray"
        exit 0
        ;;
    -xtest)
        [ -f "${MOCK_STATE}/xtest_fail" ] && exit 1
        exit 0
        ;;
    -start)
        printf '1\n' > "${MOCK_STATE}/xray_running"
        mkdir -p "${AEGIS_TMP}/.xkeen"
        : > "${AEGIS_TMP}/.xkeen/ready"
        exit 0
        ;;
    -stop)
        if [ "$(cat "${MOCK_STATE}/dirty_stop" 2>/dev/null || printf 0)" = "1" ]; then
            # Simulate clean_firewall() lock contention: first stop fails leaving dirty proxy.sh & xray alive!
            printf '0\n' > "${MOCK_STATE}/dirty_stop"
            exit 1
        fi
        printf '0\n' > "${MOCK_STATE}/xray_running"
        rm -f "${AEGIS_TMP}/.xkeen/ready"
        [ -e "${AEGIS_OPT}/etc/ndm/netfilter.d/proxy.sh" ] && : > "${AEGIS_OPT}/etc/ndm/netfilter.d/proxy.sh"
        exit 0
        ;;
    -status)
        if [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
            echo "XKeen запущен в режиме Hybrid на ядре Xray"
        else
            echo "XKeen остановлен"
        fi
        exit 0
        ;;
    -dgips)
        rm -f "${AEGIS_OPT}/etc/xkeen/ipset/"ru_exclude_ipv*.lst
        exit 0
        ;;
    -dgi)
        echo "BUG: -dgi MUST NEVER BE CALLED" >&2
        exit 99
        ;;
    -di|-d)
        exit 0
        ;;
    -auto)
        if [ "${2:-}" = "on" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^start_auto=.*/start_auto="on"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        elif [ "${2:-}" = "off" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^start_auto=.*/start_auto="off"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    *)
        exit 0
        ;;
esac
EOF
    chmod 755 "$_wmx"
}

write_mock_xray() {
    _wmr="$1"
    cat > "$_wmr" <<'EOF'
#!/bin/sh
set -u
echo "ASSET=${XRAY_LOCATION_ASSET:-} $*" >> "${MOCK_LOG}/xray.log"
case "${1:-}" in
    version)
        echo "Xray 25.3.6 (Mock)"
        exit 0
        ;;
    run)
        shift
        _test=0
        _dir=""
        while [ $# -gt 0 ]; do
            case "$1" in
                -test) _test=1 ;;
                -confdir) _dir="$2"; shift ;;
            esac
            shift
        done
        [ -n "$_dir" ] && [ -d "$_dir" ] || exit 1
        # Validate every JSON in confdir
        for _f in "$_dir"/*.json; do
            [ -e "$_f" ] || continue
            jq -e . "$_f" >/dev/null 2>&1 || exit 1
        done
        if [ "$_test" -eq 1 ]; then
            [ -n "${XRAY_LOCATION_ASSET:-}" ] && [ -f "${XRAY_LOCATION_ASSET}/aegis-site.dat" ] || exit 1
            exit 0
        fi
        # Ephemeral loopback probe daemon: sleep until killed
        exec sleep 30
        ;;
esac
exit 0
EOF
    chmod 755 "$_wmr"
    cp -p "$_wmr" "${S_STATE}/mock_xray_tpl"
}

write_mock_bins() {
    # opkg inside $S_OPT/bin/opkg
    cat > "${S_OPT}/bin/opkg" <<'EOF'
#!/bin/sh
echo "opkg $*" >> "${MOCK_LOG}/opkg.log"
case "${1:-}" in
    print-architecture)
        echo "arch all 1"
        echo "arch aarch64-3.10 10"
        ;;
    update|install)
        exit 0
        ;;
esac
exit 0
EOF
    chmod 755 "${S_OPT}/bin/opkg"

    # ndmc mock
    cat > "${S_BIN}/ndmc" <<'EOF'
#!/bin/sh
set -eu
_cmd=""
while [ $# -gt 0 ]; do
    case "$1" in
        -c) _cmd="$2"; shift ;;
    esac
    shift
done
echo "LD=${LD_LIBRARY_PATH:-} CMD=${_cmd}" >> "${MOCK_LOG}/ndmc.log"

case "$_cmd" in
    "show version")
        _rel="$(cat "${MOCK_STATE}/ndms_release")"
        printf 'model: Netcraze Ultra\nrelease: %s\n' "$_rel"
        ;;
    "authentication token generate XKeen")
        _tok="$(cat "${MOCK_STATE}/expected_rci_token")"
        printf 'token:\n    value: %s\n' "$_tok"
        ;;
    "show running-config")
        cat "${MOCK_STATE}/running_config"
        ;;
    "ip policy Policy"*" description "*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        _desc="$(printf '%s' "$_cmd" | awk '{print $5}')"
        jq --arg id "$_pid" --arg d "$_desc" \
            '.[$id] = ((.[$id] // {}) + {id:$id, description:$d, mark:"ffffd01", table:44})' \
            "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" description set.\n' "$_pid"
        ;;
    "ip policy Policy"*" permit global "*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        printf 'Network::Policy: "%s" permit global ok.\n' "$_pid"
        ;;
    "ip policy Policy"*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        jq --arg id "$_pid" \
            '.[$id] = ((.[$id] // {}) + {id:$id, mark:"ffffd01", table:44})' \
            "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" created.\n' "$_pid"
        ;;
    "no ip policy Policy"*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $4}')"
        jq --arg id "$_pid" 'del(.[$id])' "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" deleted.\n' "$_pid"
        ;;
    "ip hotspot host "*" policy "*)
        _mac="$(printf '%s' "$_cmd" | awk '{print $4}')"
        _pid="$(printf '%s' "$_cmd" | awk '{print $6}')"
        jq --arg mac "$_mac" --arg pid "$_pid" \
            '.host |= map(if (.mac | ascii_downcase) == ($mac | ascii_downcase) then .policy = $pid else . end)' \
            "${MOCK_STATE}/hotspot.json" > "${MOCK_STATE}/hotspot.json.tmp"
        mv -f "${MOCK_STATE}/hotspot.json.tmp" "${MOCK_STATE}/hotspot.json"
        printf 'Hotspot::Manager: host %s policy %s set.\n' "$_mac" "$_pid"
        ;;
    "system configuration save")
        printf 'Core::ConfigurationSaver: Saving configuration...\n'
        ;;
    *)
        printf 'OK\n'
        ;;
esac
EOF
    chmod 755 "${S_BIN}/ndmc"

    # curl mock (logs exact argv to verify zero X-Ndma-Tkn leakage)
    cat > "${S_BIN}/curl" <<'EOF'
#!/bin/sh
set -u
printf 'ARGV:' >> "${MOCK_LOG}/curl_argv.log"
for _a in "$@"; do
    printf ' [%s]' "$_a" >> "${MOCK_LOG}/curl_argv.log"
done
printf '\n' >> "${MOCK_LOG}/curl_argv.log"

_kfile=""
_ofile=""
_wfmt=""
_socks=""
_url=""
while [ $# -gt 0 ]; do
    case "$1" in
        -K) _kfile="$2"; shift ;;
        -o) _ofile="$2"; shift ;;
        -w) _wfmt="$2"; shift ;;
        --socks5-hostname) _socks="$2"; shift ;;
        --proto|--tlsv1.2|--connect-timeout|--max-time|--retry|--retry-delay|--noproxy|-H)
            case "$1" in
                --tlsv1.2) ;;
                *) shift ;;
            esac
            ;;
        -*) ;;
        http://*|https://*) _url="$1" ;;
    esac
    shift
done

write_body() {
    if [ -n "$_ofile" ]; then
        printf '%s' "$1" > "$_ofile"
    else
        printf '%s' "$1"
    fi
}

write_file() {
    if [ -n "$_ofile" ]; then
        cp -p "$1" "$_ofile"
    else
        cat "$1"
    fi
}

# Handle SOCKS5 key probe URLs
if [ -n "$_socks" ]; then
    if [ "$(cat "${MOCK_STATE}/probe_fail" 2>/dev/null || printf 0)" = "1" ]; then
        exit 7
    fi
    write_body "fl=mock
ip=198.51.100.42
warp=off
"
    exit 0
fi

# Handle RCI endpoints
case "$_url" in
    http://127.0.0.1:79/rci/*)
        _req_tok="$(cat "${MOCK_STATE}/require_rci_token" 2>/dev/null || printf 0)"
        _exp_tok="$(cat "${MOCK_STATE}/expected_rci_token" 2>/dev/null || true)"
        _got_tok=""
        if [ -n "$_kfile" ] && [ -r "$_kfile" ]; then
            _got_tok="$(sed -n 's/^header = "X-Ndma-Tkn: \(.*\)"$/\1/p' "$_kfile" | head -n 1)"
        fi
        if [ "$_req_tok" = "1" ] && [ "$_got_tok" != "$_exp_tok" ]; then
            write_body '{"error":"unauthorized"}'
            [ -n "$_wfmt" ] && printf '401'
            exit 0
        fi
        case "$_url" in
            */rci/show/version)
                _rel="$(cat "${MOCK_STATE}/ndms_release")"
                write_body "{\"model\":\"Netcraze Ultra\",\"release\":\"${_rel}\"}"
                ;;
            */rci/show/ip/policy)
                write_file "${MOCK_STATE}/policies.json"
                ;;
            */rci/show/interface)
                write_file "${MOCK_STATE}/interfaces.json"
                ;;
            */rci/show/ip/hotspot)
                write_file "${MOCK_STATE}/hotspot.json"
                ;;
            */rci/ip/http/ssl)
                write_body '{"port":443}'
                ;;
            *)
                write_body '{}'
                ;;
        esac
        [ -n "$_wfmt" ] && printf '200'
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-ip.dat.sha256)
        write_file "${MOCK_STATE}/remote/aegis-ip.dat.sha256"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-ip.dat)
        write_file "${MOCK_STATE}/remote/aegis-ip.dat"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-site.dat.sha256)
        write_file "${MOCK_STATE}/remote/aegis-site.dat.sha256"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-site.dat)
        write_file "${MOCK_STATE}/remote/aegis-site.dat"
        exit 0
        ;;
    https://mock.github.test/xkeen/latest)
        _sha="$(cat "${MOCK_STATE}/remote/xkeen.tar.gz.sha256")"
        write_body "{\"tag_name\":\"v2.3.5\",\"assets\":[{\"name\":\"xkeen.tar.gz\",\"browser_download_url\":\"https://mock.github.test/xkeen/xkeen.tar.gz\",\"digest\":\"sha256:${_sha}\"},{\"name\":\"xkeen.tar.gz.sha256\",\"browser_download_url\":\"https://mock.github.test/xkeen/xkeen.tar.gz.sha256\"}]}"
        exit 0
        ;;
    https://mock.github.test/xkeen/xkeen.tar.gz.sha256)
        write_file "${MOCK_STATE}/remote/xkeen.tar.gz.sha256"
        exit 0
        ;;
    https://mock.github.test/xkeen/xkeen.tar.gz)
        write_file "${MOCK_STATE}/remote/xkeen.tar.gz"
        exit 0
        ;;
    https://mock.github.test/xray/latest)
        write_body '{"tag_name":"v25.3.6"}'
        exit 0
        ;;
    *)
        exit 22
        ;;
esac
EOF
    chmod 755 "${S_BIN}/curl"

    # ip mock
    cat > "${S_BIN}/ip" <<'EOF'
#!/bin/sh
echo "ip $*" >> "${MOCK_LOG}/ip.log"
case "$*" in
    "-4 route show table main default")
        echo "default via 100.64.0.1 dev eth3"
        ;;
    "-4 route show table 111")
        echo "local default dev lo scope host"
        ;;
    "-4 route show table "*)
        cat "${MOCK_STATE}/policy_route"
        ;;
    "-4 rule show")
        echo "100: from all fwmark 0x111 lookup 111"
        ;;
    "-6 rule show")
        echo "100: from all fwmark 0x111 lookup 111"
        ;;
esac
exit 0
EOF
    chmod 755 "${S_BIN}/ip"

    # iptables & ip6tables mocks
    cat > "${S_BIN}/iptables" <<'EOF'
#!/bin/sh
echo "-A PREROUTING -m conntrack ! --ctstate INVALID -m mark --mark 0xffffd01 -m comment --comment xkeen_rule -j xkeen"
exit 0
EOF
    chmod 755 "${S_BIN}/iptables"
    cp -p "${S_BIN}/iptables" "${S_BIN}/ip6tables"

    # ipset mock
    cat > "${S_BIN}/ipset" <<'EOF'
#!/bin/sh
echo "aegis_dummy"
exit 0
EOF
    chmod 755 "${S_BIN}/ipset"

    # lsmod mock
    cat > "${S_BIN}/lsmod" <<'EOF'
#!/bin/sh
cat "${MOCK_STATE}/lsmod"
exit 0
EOF
    chmod 755 "${S_BIN}/lsmod"

    # insmod mock
    cat > "${S_BIN}/insmod" <<'EOF'
#!/bin/sh
echo "insmod $*" >> "${MOCK_LOG}/insmod.log"
exit 0
EOF
    chmod 755 "${S_BIN}/insmod"

    # ss mock
    cat > "${S_BIN}/ss" <<'EOF'
#!/bin/sh
cat "${MOCK_STATE}/ss"
exit 0
EOF
    chmod 755 "${S_BIN}/ss"

    # pidof mock
    cat > "${S_BIN}/pidof" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "xray" ] && [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
    echo "42424"
    exit 0
fi
exit 1
EOF
    chmod 755 "${S_BIN}/pidof"

    # killall mock
    cat > "${S_BIN}/killall" <<'EOF'
#!/bin/sh
echo "killall $*" >> "${MOCK_LOG}/killall.log"
printf '0\n' > "${MOCK_STATE}/xray_running"
exit 0
EOF
    chmod 755 "${S_BIN}/killall"

    # df mock (POSIX -Pk output: 500 MB free everywhere)
    cat > "${S_BIN}/df" <<'EOF'
#!/bin/sh
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n'
printf '/dev/mock 1048576 524288 524288 50%% /mock\n'
exit 0
EOF
    chmod 755 "${S_BIN}/df"
}

run_setup() {
    PATH="${S_BIN}:${PATH}" \
    MOCK_STATE="$S_STATE" \
    MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" \
    AEGIS_TMP="$S_TMP" \
    AEGIS_NDMC="${S_BIN}/ndmc" \
    AEGIS_RCI_BASE="http://127.0.0.1:79" \
    AEGIS_PROC_MEMINFO="${S_PROC}/meminfo" \
    AEGIS_PROC_MOUNTS="${S_PROC}/mounts" \
    AEGIS_KERNEL_RELEASE_FILE="${S_PROC}/osrelease" \
    AEGIS_PROC_NET_DIR="${S_PROC}/net" \
    AEGIS_SYS_MOD_ROOT="$S_SYS" \
    AEGIS_SKIP_UID_CHECK=1 \
    AEGIS_XKEEN_RELEASE_API="https://mock.github.test/xkeen/latest" \
    AEGIS_XRAY_RELEASE_API="https://mock.github.test/xray/latest" \
    SSH_CLIENT="${TEST_SSH_CLIENT:-192.168.1.50 54321 222}" \
    sh "$SETUP_SCRIPT" "$@"
}

# ===========================================================================
# Scenario 1: Strict POSIX syntax validation (sh -n & bash --posix -n)
# ===========================================================================
sh -n "$SETUP_SCRIPT" || fail "sh -n failed on $SETUP_SCRIPT"
bash --posix -n "$SETUP_SCRIPT" || fail "bash --posix -n failed on $SETUP_SCRIPT"
if command -v shellcheck >/dev/null 2>&1; then
    shellcheck -s sh "$SETUP_SCRIPT" || fail "shellcheck -s sh failed on $SETUP_SCRIPT"
fi
pass "Scenario 1: sh -n, bash --posix -n, and shellcheck -s sh passed"

# ===========================================================================
# Scenario 2: Blocked NDMS 5.1.9 hard-fail (0 router changes)
# ===========================================================================
setup_sandbox "s2_ndms_519"
printf '5.1.9\n' > "${S_STATE}/ndms_release"
printf '0\n' > "${S_STATE}/require_rci_token"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 2: expected non-zero exit on NDMS 5.1.9"
assert_file_contains "${CASE_DIR}/err" "5.1.9" "Scenario 2: error should mention 5.1.9"
[ ! -f "${S_OPT}/etc/xkeen/xkeen.json" ] || fail "Scenario 2: xkeen.json must not be created"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 2: configs must not be written"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 2: xkeen must not be invoked"

# Also verify blocked NDMS 4.3.10
printf '4.3.10\n' > "${S_STATE}/ndms_release"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out4310" 2>"${CASE_DIR}/err4310" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 2: expected non-zero exit on NDMS 4.3.10"
assert_file_contains "${CASE_DIR}/err4310" "4.3.10" "Scenario 2: error should mention 4.3.10"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 2: xkeen must not be invoked on 4.3.10"
pass "Scenario 2: Blocked NDMS 5.1.9 & 4.3.10 hard-failed with 0 changes"

# ===========================================================================
# Scenario 3: Missing xt_comment.ko hard-fail (0 router changes)
# ===========================================================================
setup_sandbox "s3_no_xt_comment"
rm -f "${S_SYS}/lib/modules/4.9-ndm-5/xt_comment.ko"
printf 'socket\nmultiport\ndscp\n' > "${S_PROC}/net/ip_tables_matches"
printf 'xt_TPROXY 16384 0\nxt_socket 16384 0\n' > "${S_STATE}/lsmod"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 3: expected non-zero exit when xt_comment.ko is missing"
assert_file_contains "${CASE_DIR}/err" "xt_comment.ko" "Scenario 3: error should mention xt_comment.ko"
assert_file_contains "${CASE_DIR}/err" "Netfilter" "Scenario 3: error should mention Netfilter Web UI instructions"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 3: configs must not be written"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 3: xkeen must not be invoked"
pass "Scenario 3: Missing xt_comment.ko hard-failed with 0 changes"

# ===========================================================================
# Scenario 4: 1-byte tampered #AEGIS1: bundle hard-fail + raw-shell safety
# ===========================================================================
setup_sandbox "s4_tamper_and_shellsafe"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b_ok.aegis" "V1+GZ"

# Flip 1 byte in first base64 body line (line 2)
awk 'NR==2 { c=substr($0,10,1); r=(c=="A"?"B":"A"); print substr($0,1,9) r substr($0,11); next } { print }' \
    "${CASE_DIR}/b_ok.aegis" > "${CASE_DIR}/b_bad.aegis"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_bad.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 4a: tampered bundle must fail"
assert_file_contains "${CASE_DIR}/err" "SHA-256" "Scenario 4a: error should mention SHA-256 mismatch"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 4a: no files may be written on tampered bundle"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 4a: xkeen must not be called on tampered bundle"

# Raw-shell comment safety: executing #AEGIS1: lines via sh -c runs 0 commands
_raw_out="$(sh -c "$(cat "${CASE_DIR}/b_ok.aegis")" 2>&1)"
assert_eq "$_raw_out" "" "Scenario 4b: raw sh -c execution of #AEGIS1: bundle must produce 0 output / 0 commands"

# Strict filename whitelist: reject path traversal / unknown filename
jq '.files["../evil.json"] = "{}"' "${CASE_DIR}/p.json" > "${CASE_DIR}/p_evil.json"
make_bundle "${CASE_DIR}/p_evil.json" "${CASE_DIR}/b_evil.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_evil.aegis" >"${CASE_DIR}/out_evil" 2>"${CASE_DIR}/err_evil" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 4c: path traversal filename must be rejected"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 4c: xkeen must not be called on rejected filename"
pass "Scenario 4: 1-byte tampered V1+GZ bundle rejected, path traversal blocked, #AEGIS1: raw-shell safe"

# ===========================================================================
# Scenario 5: Dead VLESS key probe aborts BEFORE touching live configs or xkeen
# ===========================================================================
setup_sandbox "s5_dead_key_probe"
printf '1\n' > "${S_STATE}/probe_fail"
printf '{"sentinel":"original-live-config"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 5: dead key probe must abort"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "original-live-config" "Scenario 5: live 04_outbounds.json must remain untouched"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 5: xkeen must not be started when key probe fails"
pass "Scenario 5: Dead VLESS key probe aborted with 0 live config/xkeen mutations"

# ===========================================================================
# Scenario 6: Empty policy blackhole guard (unreachable default -> no ip policy, exit 20)
# ===========================================================================
setup_sandbox "s6_blackhole_guard"
printf 'unreachable default\n' > "${S_STATE}/policy_route"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "20" "Scenario 6: blackhole guard must exit 20"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_POLICY_MANUAL__" "Scenario 6: must print __AEGIS_POLICY_MANUAL__"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=no ip policy Policy0" "Scenario 6: must delete empty Policy0 via no ip policy Policy0"
assert_file_not_contains "${S_LOG}/ndmc.log" "ip hotspot host" "Scenario 6: must NOT bind MAC to blackholed policy"
assert_file_not_contains "${S_LOG}/xkeen.log" "-start" "Scenario 6: must NOT start xkeen on blackholed policy"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 6: xray must remain stopped"
pass "Scenario 6: Empty policy blackhole guard removed Policy0, kept XKeen stopped, exited 20"

# ===========================================================================
# Scenario 7: Happy path NDMS 5.2+, fresh XKeen install, curl -K, auto-policy,
#             MAC bind, -dgips (NOT -dgi), two-phase --stage1 -> --commit
# ===========================================================================
setup_sandbox "s7_happy_ndms52"
# Force fresh XKeen + Xray install via mock GitHub release tarball + SHA-256
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray"
# Create stale geoipset to verify -dgips (and NEVER -dgi)
mkdir -p "${S_OPT}/etc/xkeen/ipset"
printf '77.88.0.0/16\n' > "${S_OPT}/etc/xkeen/ipset/ru_exclude_ipv4.lst"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1+GZ"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 7: --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 7: must print __AEGIS_STAGE1_OK__"

# Verify X-Ndma-Tkn NEVER leaked into curl argv
assert_file_not_contains "${S_LOG}/curl_argv.log" "X-Ndma-Tkn" "Scenario 7: X-Ndma-Tkn must NEVER appear in curl argv"
assert_file_not_contains "${S_LOG}/curl_argv.log" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 7: token value must NEVER appear in curl argv"
assert_file_contains "${S_LOG}/curl_argv.log" "[-K]" "Scenario 7: curl must use -K config file"

# Verify fresh XKeen install invoked -i auto with mandatory flags & unpacked .xkeen
[ -d "${S_OPT}/sbin/.xkeen" ] || fail "Scenario 7: _xkeen must be unpacked atomically to .xkeen"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -i auto cores=xray xray=v25.3.6 geo=off geoipset=off cron=off autostart=off" \
    "Scenario 7: xkeen -i auto must pass stable xray tag and geo/geoipset/cron/autostart=off"

# Verify geoipset disabled via -dgips and NEVER -dgi
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -dgips" "Scenario 7: stale geoipset must be disabled via -dgips"
assert_file_not_contains "${S_LOG}/xkeen.log" " -dgi " "Scenario 7: -dgi must NEVER be called"
[ ! -f "${S_OPT}/etc/xkeen/ipset/ru_exclude_ipv4.lst" ] || fail "Scenario 7: geoipset file should be removed"

# Verify auto-policy + MAC bind + save
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip policy Policy0 permit global ISP" "Scenario 7: auto-policy must bind ISP"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host aa:bb:cc:dd:ee:01 policy Policy0" "Scenario 7: caller MAC must be bound"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=system configuration save" "Scenario 7: NDMS config must be saved"

# Verify canary is armed before commit, then commit
[ -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 7: canary arm file must exist after --stage1"
[ -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 7: canary pid file must exist after --stage1"
_wpid="$(cat "${S_TMP}/.aegis-canary.pid")"

_rc=0
run_setup --commit >"${CASE_DIR}/c.out" 2>"${CASE_DIR}/c.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 7: --commit must exit 0 (stderr: $(cat "${CASE_DIR}/c.err"))"

[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 7: --commit must disarm canary"
[ ! -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 7: --commit must remove canary pid file"
sleep 1
if kill -0 "$_wpid" 2>/dev/null; then
    fail "Scenario 7: --commit must terminate watchdog PID $_wpid"
fi

# Verify xkeen.json 0600 + rci_token preserved
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 7: xkeen.json must be 0600"
assert_eq "$(jq -r '.xkeen.rci_token' "${S_OPT}/etc/xkeen/xkeen.json")" "SUPER_SECRET_RCI_TOKEN_999" \
    "Scenario 7: rci_token must be preserved in xkeen.json"

# Verify updater, cron, S05crond, initrc check, delays, and autostart
[ -x "${S_OPT}/bin/aegis-xkeen-update.sh" ] || fail "Scenario 7: updater script must be installed executable"
assert_file_contains "${S_OPT}/var/spool/cron/crontabs/root" "17 4 * * * ${S_OPT}/bin/aegis-xkeen-update.sh" "Scenario 7: cron entry missing"
assert_file_contains "${S_LOG}/s05crond.log" "S05crond start" "Scenario 7: S05crond must be started"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=show running-config" "Scenario 7: pre-reboot check must inspect opkg initrc"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -di 20" "Scenario 7: boot init_delay tuning missing"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -d 60" "Scenario 7: boot start_delay tuning missing"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -auto on" "Scenario 7: xkeen -auto on must run on commit"
assert_file_contains "${CASE_DIR}/c.err" "НЕ ПОДТВЕРЖДЁН ДО РЕАЛЬНОЙ ПЕРЕЗАГРУЗКИ" "Scenario 7: blunt reboot warning required"

# Validate generated rollback and diag scripts are strictly POSIX syntax clean
sh -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 7: generated rollback failed sh -n"
bash --posix -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 7: generated rollback failed bash --posix -n"
sh -n "${S_OPT}/bin/aegis-xkeen-diag" || fail "Scenario 7: generated diag failed sh -n"
bash --posix -n "${S_OPT}/bin/aegis-xkeen-diag" || fail "Scenario 7: generated diag failed bash --posix -n"
pass "Scenario 7: Happy path NDMS 5.2+ (curl -K, fresh XKeen, -dgips, auto-policy, MAC bind, --stage1 -> --commit)"

# ===========================================================================
# Scenario 8: Single-process --wait-stdin-verdict (COMMIT vs ABORT)
# ===========================================================================
# 8a: --bundle <path> + COMMIT on stdin
setup_sandbox "s8a_wait_commit"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
printf 'COMMIT\n' | run_setup --lazy --wait-stdin-verdict --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 8a: COMMIT verdict must exit 0 (stderr: $(cat "${CASE_DIR}/err"))"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_STAGE1_OK__" "Scenario 8a: must print __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -auto on" "Scenario 8a: COMMIT must run commit phase"
[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 8a: canary must be disarmed after COMMIT"

# 8b: Both bundle AND ABORT verdict streamed on stdin (no --bundle flag!)
setup_sandbox "s8b_wait_abort"
printf '{"sentinel":"pre-abort-config"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
{ cat "${CASE_DIR}/b.aegis"; printf 'ABORT\n'; } | run_setup --lazy --wait-stdin-verdict \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 8b: ABORT verdict must exit non-zero"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_STAGE1_OK__" "Scenario 8b: must print __AEGIS_STAGE1_OK__ before reading verdict"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "pre-abort-config" "Scenario 8b: ABORT must roll back to pre-abort config"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 8b: ABORT must stop XKeen"
pass "Scenario 8: Single-process --wait-stdin-verdict (COMMIT committed; stdin bundle + ABORT rolled back)"

# ===========================================================================
# Scenario 9: SSH-drop canary watchdog (AEGIS_CANARY_SECONDS=2 + dirty proxy.sh)
# ===========================================================================
setup_sandbox "s9_canary_watchdog"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
AEGIS_CANARY_SECONDS=2 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 9: --stage1 must exit 0"

# Simulate dirty netfilter lock contention: non-empty proxy.sh, schedule hook, live xray, dirty_stop=1
printf '#!/bin/sh\niptables -t mangle -A PREROUTING -j xkeen\n' > "${S_OPT}/etc/ndm/netfilter.d/proxy.sh"
: > "${S_OPT}/etc/ndm/schedule.d/00-xkeen-hotspot-sync.sh"
mkdir -p "${S_TMP}/.xkeen"
: > "${S_TMP}/.xkeen/ready"
printf '1\n' > "${S_STATE}/xray_running"
printf '1\n' > "${S_STATE}/dirty_stop"

# Wait for 2-second detached watchdog to fire without calling --commit
sleep 4

[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 9: watchdog must clear .aegis-canary-armed"
[ ! -f "${S_TMP}/.xkeen/ready" ] || fail "Scenario 9: watchdog must remove /tmp/.xkeen/ready"
[ ! -f "${S_OPT}/etc/ndm/schedule.d/00-xkeen-hotspot-sync.sh" ] || fail "Scenario 9: watchdog must remove schedule hook"
[ ! -s "${S_OPT}/etc/ndm/netfilter.d/proxy.sh" ] || fail "Scenario 9: watchdog must truncate dirty proxy.sh to 0 bytes"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 9: watchdog must kill xray"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -stop" "Scenario 9: watchdog must stop XKeen with XKEEN_FOREGROUND=1"
assert_file_contains "${S_LOG}/killall.log" "killall -9 xray" "Scenario 9: watchdog must killall -9 xray on dirty stop"
pass "Scenario 9: Detached 2s SSH-drop canary watchdog stopped XKeen (XKEEN_FOREGROUND=1), cleared ready & dirty proxy.sh"

# ===========================================================================
# Scenario 10: Idempotent re-run (0 dup cron, 0600 rci_token preserved) +
#              aegis-xkeen-diag secret redaction + aegis-xkeen-rollback restoration
# ===========================================================================
setup_sandbox "s10_idem_diag_rollback"
# Seed pre-existing router state
cat > "${S_OPT}/etc/xkeen/xkeen.json" <<'EOF'
{
  "xkeen": {
    "rci_token": "SUPER_SECRET_RCI_TOKEN_999",
    "policy": "xkeen",
    "gh_proxy": "https://custom-proxy.example/"
  }
}
EOF
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
printf '{"sentinel":"original-before-run1"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"sentinel":"original-routing"}\n' > "${S_OPT}/etc/xray/configs/05_routing.json"
printf '0 3 * * * /opt/bin/other-job.sh\n' > "${S_OPT}/var/spool/cron/crontabs/root"
chmod 600 "${S_OPT}/var/spool/cron/crontabs/root"

# Save checksums of pre-run1 state for exact rollback verification later
ORIG_OUTB_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"
ORIG_ROUT_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")"
ORIG_XJ_SHA="$(sha256_of "${S_OPT}/etc/xkeen/xkeen.json")"
ORIG_CRON_SHA="$(sha256_of "${S_OPT}/var/spool/cron/crontabs/root")"

# Run 1 (multi-key with 00_observatory.json)
make_payload_json "${CASE_DIR}/p1.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p1.json" "${CASE_DIR}/b1.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b1.aegis" >/dev/null 2>"${CASE_DIR}/r1s1.err" \
    || fail "Scenario 10: run 1 stage1 failed: $(cat "${CASE_DIR}/r1s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r1c.err" \
    || fail "Scenario 10: run 1 commit failed: $(cat "${CASE_DIR}/r1c.err")"
SNAP1="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ -f "${S_OPT}/etc/xray/configs/00_observatory.json" ] || fail "Scenario 10: run 1 should install 00_observatory.json"

# Sleep 1s so snapshot 2 gets a distinct timestamp, then Run 2 (single-key idempotent re-run)
sleep 1
make_payload_json "${CASE_DIR}/p2.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b2.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b2.aegis" >/dev/null 2>"${CASE_DIR}/r2s1.err" \
    || fail "Scenario 10: run 2 stage1 failed: $(cat "${CASE_DIR}/r2s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r2c.err" \
    || fail "Scenario 10: run 2 commit failed: $(cat "${CASE_DIR}/r2c.err")"

# Assert idempotency: 00_observatory.json removed, 0600 rci_token & gh_proxy preserved, 0 dup cron lines, -i auto skipped
[ ! -f "${S_OPT}/etc/xray/configs/00_observatory.json" ] || fail "Scenario 10: obsolete 00_observatory.json must be removed on single-key re-run"
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 10: xkeen.json must stay 0600"
assert_eq "$(jq -r '.xkeen.rci_token' "${S_OPT}/etc/xkeen/xkeen.json")" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 10: rci_token must survive re-run"
assert_eq "$(jq -r '.xkeen.gh_proxy' "${S_OPT}/etc/xkeen/xkeen.json")" "https://custom-proxy.example/" "Scenario 10: gh_proxy must survive re-run"
_cron_cnt="$(grep -c 'aegis-xkeen-update\.sh' "${S_OPT}/var/spool/cron/crontabs/root")"
assert_eq "$_cron_cnt" "1" "Scenario 10: cron must have exactly 1 aegis-xkeen-update.sh line (0 duplicates)"
assert_file_contains "${S_OPT}/var/spool/cron/crontabs/root" "/opt/bin/other-job.sh" "Scenario 10: pre-existing cron jobs must be preserved"
assert_file_not_contains "${S_LOG}/xkeen.log" " -i auto " "Scenario 10: pre-installed xkeen/xray must skip -i auto"

# Assert aegis-xkeen-diag secret redaction (even when secrets appear in Xray error.log!)
cat > "${S_OPT}/var/log/xray/error.log" <<'EOF'
2026/12/29 [Warning] failed to dial 203.0.113.77:443 id=11111111-2222-3333-4444-555555555555 pbk=TEST_PUBKEY_SECRET_XYZ987
2026/12/29 [Warning] header X-Ndma-Tkn: SUPER_SECRET_RCI_TOKEN_999 path=/secret-xhttp-path spx=/secret-spider-path
EOF
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag.out" 2>"${CASE_DIR}/diag.err" \
    || fail "Scenario 10: aegis-xkeen-diag failed: $(cat "${CASE_DIR}/diag.err")"

assert_file_not_contains "${CASE_DIR}/diag.out" "11111111-2222-3333-4444-555555555555" "Scenario 10: UUID leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "TEST_PUBKEY_SECRET_XYZ987" "Scenario 10: publicKey leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 10: rci_token leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "203.0.113.77" "Scenario 10: VPS IP leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "/secret-xhttp-path" "Scenario 10: XHTTP path leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "/secret-spider-path" "Scenario 10: spiderX leaked in diag!"
assert_file_contains "${CASE_DIR}/diag.out" "[REDACTED]" "Scenario 10: diag output should show [REDACTED] markers"
assert_file_contains "${CASE_DIR}/diag.out" "yandex.ru/internet" "Scenario 10: diag should include verified yandex.ru/internet SSR hint"
assert_file_contains "${CASE_DIR}/diag.out" "proxy_dns" "Scenario 10: diag should include 02_dns vs proxy_dns truth"

# Assert aegis-xkeen-rollback exact restoration to pre-run1 snapshot ($SNAP1)
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" "$SNAP1" > "${CASE_DIR}/rb.out" 2>"${CASE_DIR}/rb.err" \
    || fail "Scenario 10: aegis-xkeen-rollback failed: $(cat "${CASE_DIR}/rb.err")"

assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$ORIG_OUTB_SHA" "Scenario 10: 04_outbounds.json must match original byte-for-byte"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")" "$ORIG_ROUT_SHA" "Scenario 10: 05_routing.json must match original byte-for-byte"
assert_eq "$(sha256_of "${S_OPT}/etc/xkeen/xkeen.json")" "$ORIG_XJ_SHA" "Scenario 10: xkeen.json must match original byte-for-byte"
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 10: restored xkeen.json must be 0600"
assert_eq "$(sha256_of "${S_OPT}/var/spool/cron/crontabs/root")" "$ORIG_CRON_SHA" "Scenario 10: crontab.root must match original byte-for-byte"
[ ! -f "${S_OPT}/etc/xray/dat/aegis-site.dat" ] || fail "Scenario 10: newly installed aegis-site.dat must be removed on rollback"
[ ! -f "${S_OPT}/bin/aegis-xkeen-update.sh" ] || fail "Scenario 10: newly installed updater must be removed on rollback"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 10: XKeen must remain stopped (was stopped before run1)"
pass "Scenario 10: Idempotent re-run (0 dup cron, 0600 rci_token), diag redaction, and rollback restoration passed"

printf '\nALL %d/10 SCENARIOS PASSED (0 failures)\n' "$PASS_COUNT"
