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
    find "$SANDBOX_ROOT" \( -name '.aegis-canary.pid' -o -name '.aegis-canary.pid.sleep' \) 2>/dev/null | while IFS= read -r _pf; do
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
    unset TEST_SSH_CLIENT || true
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
        if [ "$(cat "${MOCK_STATE}/strict_already_running" 2>/dev/null || printf 0)" = "1" ] \
           && [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
            echo "Прокси-клиент уже запущен"
            exit 0
        fi
        printf '1\n' > "${MOCK_STATE}/xray_running"
        if [ -f "${AEGIS_OPT}/etc/xray/configs/05_routing.json" ]; then
            if command -v sha256sum >/dev/null 2>&1; then
                sha256sum "${AEGIS_OPT}/etc/xray/configs/05_routing.json" | awk '{print tolower($1)}' > "${MOCK_STATE}/loaded_routing.sha"
            else
                shasum -a 256 "${AEGIS_OPT}/etc/xray/configs/05_routing.json" | awk '{print tolower($1)}' > "${MOCK_STATE}/loaded_routing.sha"
            fi
        fi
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
    -di)
        if [ -n "${2:-}" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed "s/^init_delay=.*/init_delay=\"${2}\"/" "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -d)
        if [ -n "${2:-}" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed "s/^start_delay=.*/start_delay=\"${2}\"/" "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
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
        # Ephemeral loopback probe daemon: optional cold-start delay, register ports in mock ss, then sleep until killed
        _delay="$(cat "${MOCK_STATE}/xray_coldstart_delay" 2>/dev/null || printf 0)"
        case "$_delay" in
            *[!0-9]*|""|0) ;;
            *) sleep "$_delay" ;;
        esac
        if [ -f "${_dir}/03_inbounds.json" ]; then
            jq -r '.inbounds[]?.port // empty' "${_dir}/03_inbounds.json" 2>/dev/null | while IFS= read -r _pp; do
                [ -n "$_pp" ] || continue
                printf 'LISTEN 0 128 127.0.0.1:%s 0.0.0.0:*\n' "$_pp" >> "${MOCK_STATE}/ss"
            done
        fi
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
    "known host "*)
        printf 'Core::KnownHosts: host registered.\n'
        ;;
    "ip hotspot host "*" permit")
        printf 'Hotspot::Manager: permit applied.\n'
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
    _sport="${_socks##*:}"
    if [ "$(cat "${MOCK_STATE}/require_ss_listen" 2>/dev/null || printf 0)" = "1" ]; then
        if ! grep -Eq "[:.]${_sport}([[:space:]]|$)" "${MOCK_STATE}/ss" 2>/dev/null; then
            exit 7
        fi
    fi
    if [ "$(cat "${MOCK_STATE}/probe_fail" 2>/dev/null || printf 0)" = "1" ]; then
        exit 28
    fi
    if [ -f "${MOCK_STATE}/probe_fail_ports" ] && grep -Fx "$_sport" "${MOCK_STATE}/probe_fail_ports" >/dev/null 2>&1; then
        exit 28
    fi
    if [ "$_url" = "https://ipv4.icanhazip.com" ]; then
        write_body "198.51.100.42
"
        exit 0
    fi
    _pip="198.51.100.42"
    if [ -f "${MOCK_STATE}/probe_ip_${_sport}" ]; then
        _pip="$(cat "${MOCK_STATE}/probe_ip_${_sport}" | tr -d '\r\n ')"
    elif [ -f "${MOCK_STATE}/probe_ip_all" ]; then
        _pip="$(cat "${MOCK_STATE}/probe_ip_all" | tr -d '\r\n ')"
    fi
    write_body "fl=mock
ip=${_pip}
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
    https://ipv4.icanhazip.com)
        write_body "203.0.113.1
"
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
    "neigh show"*)
        if [ -f "${MOCK_STATE}/neigh" ]; then
            if [ $# -ge 3 ]; then
                awk -v ip="$3" 'tolower($1)==tolower(ip)' "${MOCK_STATE}/neigh"
            else
                cat "${MOCK_STATE}/neigh"
            fi
        fi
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

# Wait up to 8s for 2-second detached watchdog to fire without calling --commit
_w9=0
while [ -f "${S_TMP}/.aegis-canary-armed" ] && [ "$_w9" -lt 8 ]; do
    sleep 1
    _w9=$((_w9 + 1))
done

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

# ===========================================================================
# Scenario 11 (#1): Atomic backup latest symlink on ubifs (MAX_BACKUPS=1)
#                   survives 2 consecutive installs and aegis-xkeen-rollback
# ===========================================================================
setup_sandbox "s11_ubifs_latest_symlink"
cat > "${S_PROC}/mounts" <<EOF
/dev/root / squashfs ro 0 0
ubi0:opt ${S_OPT} ubifs rw,noatime 0 0
tmpfs ${S_TMP} tmpfs rw 0 0
EOF
printf '{"sentinel":"pre-run1-ubifs"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"

make_payload_json "${CASE_DIR}/p1.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p1.json" "${CASE_DIR}/b1.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b1.aegis" >/dev/null 2>"${CASE_DIR}/r1.err" \
    || fail "Scenario 11: run 1 stage1 failed: $(cat "${CASE_DIR}/r1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r1c.err" \
    || fail "Scenario 11: run 1 commit failed: $(cat "${CASE_DIR}/r1c.err")"
SNAP1_U="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ -n "$SNAP1_U" ] && [ -d "${S_OPT}/backups/aegis-xkeen/latest" ] || fail "Scenario 11: run 1 latest symlink invalid"

# Tag Run 1 installed 04_outbounds.json so we can verify rollback restores Run 1 (not wiped!)
RUN1_OUTB_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"

sleep 1
make_payload_json "${CASE_DIR}/p2.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b2.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b2.aegis" >/dev/null 2>"${CASE_DIR}/r2.err" \
    || fail "Scenario 11: run 2 stage1 failed: $(cat "${CASE_DIR}/r2.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r2c.err" \
    || fail "Scenario 11: run 2 commit failed: $(cat "${CASE_DIR}/r2c.err")"
SNAP2_U="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ "$SNAP2_U" != "$SNAP1_U" ] || fail "Scenario 11: latest symlink stuck on SNAP1 ($SNAP1_U)"
[ -d "${S_OPT}/backups/aegis-xkeen/latest" ] || fail "Scenario 11: latest symlink is dangling after ubifs MAX_BACKUPS=1 rotation!"
[ ! -e "${S_OPT}/backups/aegis-xkeen/${SNAP1_U}" ] || fail "Scenario 11: SNAP1 should be rotated out on ubifs MAX_BACKUPS=1"

PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" >"${CASE_DIR}/rb.out" 2>"${CASE_DIR}/rb.err" \
    || fail "Scenario 11: aegis-xkeen-rollback failed on ubifs latest: $(cat "${CASE_DIR}/rb.err")"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$RUN1_OUTB_SHA" \
    "Scenario 11: rollback via latest must restore Run 1 config"
pass "Scenario 11 (#1): ubifs MAX_BACKUPS=1 consecutive installs updated latest symlink cleanly and rollback succeeded"

# ===========================================================================
# Scenario 12 (#2): Re-run while xray is already running reloads cleanly
#                   (stop_xkeen_sync before xkeen -start) & emits __AEGIS_VPN_IP__
# ===========================================================================
setup_sandbox "s12_rerun_active_xkeen"
printf '1\n' > "${S_STATE}/strict_already_running"
printf '1\n' > "${S_STATE}/xray_running"
printf 'STALE_ROUTING_SHA\n' > "${S_STATE}/loaded_routing.sha"
printf '{"Policy0":{"id":"Policy0","description":"xkeen","mark":"ffffd01","table":44}}\n' > "${S_STATE}/policies.json"
printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":"Policy0"}]}\n' > "${S_STATE}/hotspot.json"

make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 12: stage1 failed: $(cat "${CASE_DIR}/s1.err")"

assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=198.51.100.42" "Scenario 12: must emit __AEGIS_VPN_IP__=<ip>"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 12: must emit __AEGIS_STAGE1_OK__"
_vpn_ln="$(grep -n '^__AEGIS_VPN_IP__=' "${CASE_DIR}/s1.out" | head -n 1 | cut -d: -f1)"
_ok_ln="$(grep -n '^__AEGIS_STAGE1_OK__$' "${CASE_DIR}/s1.out" | head -n 1 | cut -d: -f1)"
[ "$_vpn_ln" -lt "$_ok_ln" ] || fail "Scenario 12: __AEGIS_VPN_IP__ must be emitted before __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -stop" "Scenario 12: stop_xkeen_sync must run before xkeen -start"
_new_rout_sha="$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")"
assert_eq "$(cat "${S_STATE}/loaded_routing.sha")" "$_new_rout_sha" \
    "Scenario 12: xkeen -start must reload new 05_routing.json (not no-op while xray was already running)"
run_setup --commit >/dev/null 2>&1 || fail "Scenario 12: commit failed"
pass "Scenario 12 (#2): Active-XKeen re-run stopped/reloaded xray cleanly and emitted __AEGIS_VPN_IP__ before __AEGIS_STAGE1_OK__"

# ===========================================================================
# Scenario 13 (#4): Flat Xray v25/v26 Trojan + SS-2022 + SOCKS5 + VLESS enc +
#                   XHTTP extra + tcp/kcp + gh_proxy redaction & RCI_TOK filter
# ===========================================================================
setup_sandbox "s13_diag_v25_secrets"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 13: stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >/dev/null 2>&1 || fail "Scenario 13: commit failed"

# Overwrite 04_outbounds.json with real flat Xray v25/v26 schema (Trojan, SS-2022, SOCKS5, VLESS enc + XHTTP extra + KCP seed)
cat > "${S_OPT}/etc/xray/configs/04_outbounds.json" <<'EOF'
{
  "outbounds": [
    {
      "tag": "proxy-1",
      "protocol": "vless",
      "settings": {
        "address": "vless-flat.secret.example",
        "port": 443,
        "id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        "encryption": "mlkem768x25519plus.native.0rtt.FLAT_VLESS_ENC_KEY_777"
      },
      "streamSettings": {
        "network": "xhttp",
        "security": "reality",
        "realitySettings": {
          "serverName": "sni-flat.example",
          "publicKey": "FLAT_REALITY_PUBKEY_999"
        },
        "xhttpSettings": {
          "path": "/flat-xhttp-path",
          "host": "xhttp-host.secret.example",
          "extra": {
            "downloadSettings": {
              "address": "extra-cdn.secret.example",
              "xhttpSettings": {
                "host": "extra-cdn-host.secret.example",
                "path": "/secret-extra-dl-path"
              }
            },
            "headers": { "X-Secret-Hdr": "EXTRA_HEADER_TOKEN_555" }
          }
        }
      }
    },
    {
      "tag": "proxy-2",
      "protocol": "trojan",
      "settings": {
        "address": "trojan-flat.secret.example",
        "port": 443,
        "password": "FLAT_TROJAN_PASSWORD_888"
      },
      "streamSettings": {
        "network": "tcp",
        "tcpSettings": {
          "header": {
            "type": "http",
            "request": {
              "path": ["/secret-tcp-http-path"],
              "headers": { "Host": ["tcp-host.secret.example"] }
            }
          }
        }
      }
    },
    {
      "tag": "proxy-3",
      "protocol": "shadowsocks",
      "settings": {
        "address": "ss-flat.secret.example",
        "port": 8388,
        "method": "2022-blake3-aes-128-gcm",
        "password": "SS2022_BASE64_KEY_SECRET_444=="
      }
    },
    {
      "tag": "proxy-4",
      "protocol": "socks",
      "settings": {
        "address": "socks-flat.secret.example",
        "port": 1080,
        "user": "FLAT_SOCKS_USER_333",
        "pass": "FLAT_SOCKS_PASS_222"
      },
      "streamSettings": {
        "network": "kcp",
        "kcpSettings": { "seed": "FLAT_KCP_SEED_111" }
      }
    }
  ]
}
EOF
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"

cat > "${S_OPT}/etc/xkeen/xkeen.json" <<'EOF'
{
  "xkeen": {
    "rci_token": "SUPER_SECRET_RCI_TOKEN_999",
    "gh_proxy": "https://private-mirror.secret.example/tok123/"
  }
}
EOF
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"

cat > "${S_OPT}/var/log/xray/error.log" <<'EOF'
err1: FLAT_TROJAN_PASSWORD_888 SS2022_BASE64_KEY_SECRET_444== FLAT_SOCKS_USER_333 FLAT_SOCKS_PASS_222
err2: mlkem768x25519plus.native.0rtt.FLAT_VLESS_ENC_KEY_777 extra-cdn.secret.example /secret-extra-dl-path EXTRA_HEADER_TOKEN_555
err3: /secret-tcp-http-path tcp-host.secret.example FLAT_KCP_SEED_111 https://private-mirror.secret.example/tok123/
err4: json {"user":"JSON_FALLBACK_USER","pass":"JSON_FALLBACK_PASS","encryption":"JSON_FALLBACK_ENC","seed":"JSON_FALLBACK_SEED","gh_proxy":"JSON_FALLBACK_GHP"}
EOF

PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag.out" 2>"${CASE_DIR}/diag.err" \
    || fail "Scenario 13: aegis-xkeen-diag failed: $(cat "${CASE_DIR}/diag.err")"

for _sec in \
    "FLAT_TROJAN_PASSWORD_888" \
    "SS2022_BASE64_KEY_SECRET_444==" \
    "FLAT_SOCKS_USER_333" \
    "FLAT_SOCKS_PASS_222" \
    "FLAT_VLESS_ENC_KEY_777" \
    "extra-cdn.secret.example" \
    "/secret-extra-dl-path" \
    "EXTRA_HEADER_TOKEN_555" \
    "/secret-tcp-http-path" \
    "tcp-host.secret.example" \
    "FLAT_KCP_SEED_111" \
    "private-mirror.secret.example" \
    "JSON_FALLBACK_USER" \
    "JSON_FALLBACK_PASS" \
    "JSON_FALLBACK_ENC" \
    "JSON_FALLBACK_SEED" \
    "JSON_FALLBACK_GHP"
do
    assert_file_not_contains "${CASE_DIR}/diag.out" "$_sec" "Scenario 13: secret leaked in diag output: $_sec"
done

# Verify malformed RCI_TOK with quote/newline is rejected and NOT injected into curl -K
jq -n '{xkeen:{rci_token:"bad\"\nurl = \"http://evil.invalid"}}' > "${S_OPT}/etc/xkeen/xkeen.json"
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag_badtok.out" 2>"${CASE_DIR}/diag_badtok.err" \
    || fail "Scenario 13b: diag with invalid rci_token failed"
assert_file_contains "${CASE_DIR}/diag_badtok.out" "rci_token: EMPTY" "Scenario 13b: invalid rci_token must be cleared before writing curl -K"
pass "Scenario 13 (#4): Flat Xray v25/v26 secrets (Trojan, SS-2022, SOCKS5, VLESS enc, XHTTP extra, tcp/kcp, gh_proxy) redacted & invalid RCI_TOK neutralized"

# ===========================================================================
# Scenario 14 (#6): 2s cold-start xray probe + 2-key failover (proxy-1 dead, proxy-2 alive)
# ===========================================================================
# 14a: 2s cold-start xray
setup_sandbox "s14a_coldstart_probe"
printf '2\n' > "${S_STATE}/xray_coldstart_delay"
printf '1\n' > "${S_STATE}/require_ss_listen"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 14a: 2s cold-start xray probe should succeed (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 14a: must pass after 2s cold-start"
run_setup --commit >/dev/null 2>&1 || true

# 14b: 2-key failover where proxy-1 (port 10855) fails and proxy-2 (port 10856) succeeds
setup_sandbox "s14b_multikey_failover"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
_multi_outb='{"outbounds":[{"tag":"proxy-1","protocol":"vless","settings":{"address":"203.0.113.11","port":443,"id":"11111111-2222-3333-4444-555555555551"}},{"tag":"proxy-2","protocol":"vless","settings":{"address":"203.0.113.22","port":443,"id":"11111111-2222-3333-4444-555555555552"}},{"tag":"direct","protocol":"freedom"},{"tag":"block","protocol":"blackhole"}]}'
jq --arg f04 "$_multi_outb" '.files["04_outbounds.json"] = $f04' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
printf '10855\n' > "${S_STATE}/probe_fail_ports"
printf '198.51.100.88\n' > "${S_STATE}/probe_ip_10856"

run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 14b: 2-key failover must succeed when proxy-2 is healthy (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.err" "[WARN] VPN-узел proxy-1 не отвечает" "Scenario 14b: must log [WARN] for dead proxy-1"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=198.51.100.88" "Scenario 14b: must emit healthy proxy-2 egress IP"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 14b: must emit __AEGIS_STAGE1_OK__"
run_setup --commit >/dev/null 2>&1 || true

# 14c: Both proxy-1 and proxy-2 dead -> must fail with 0 live changes
setup_sandbox "s14c_multikey_all_dead"
printf '{"sentinel":"keep-live-untouched"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
jq --arg f04 "$_multi_outb" '.files["04_outbounds.json"] = $f04' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
printf '10855\n10856\n' > "${S_STATE}/probe_fail_ports"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 14c: must fail when ALL proxy outbounds fail"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "keep-live-untouched" "Scenario 14c: live config must stay untouched"
pass "Scenario 14 (#6): 2s cold-start probe succeeded, 2-key failover passed with [WARN] on dead proxy-1, all-dead aborted cleanly"

# ===========================================================================
# Scenario 15 (#7): IPv6 caller ip neigh MAC lookup + unconfirmed MAC exit 20
# ===========================================================================
# 15a: IPv6 caller with zone suffix resolved via ip neigh (case-insensitive MAC match)
setup_sandbox "s15a_ipv6_neigh_mac"
printf 'fd00::50 dev br0 lladdr AA:BB:CC:DD:EE:01 REACHABLE\n' > "${S_STATE}/neigh"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="fd00::50%br0 54321 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 15a: IPv6 caller resolved via ip neigh must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host aa:bb:cc:dd:ee:01 policy Policy0" "Scenario 15a: MAC resolved from ip neigh must be bound"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 15a: must emit __AEGIS_STAGE1_OK__"
run_setup --commit >/dev/null 2>&1 || true

# 15b: Unconfirmed MAC under TWO_PHASE=1 -> exit 20 (__AEGIS_POLICY_MANUAL__), no xkeen -start, configs intact
setup_sandbox "s15b_unconfirmed_mac_exit20"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="fd00::99 54321 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "20" "Scenario 15b: unconfirmed caller MAC under TWO_PHASE=1 must exit 20"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_POLICY_MANUAL__" "Scenario 15b: must emit __AEGIS_POLICY_MANUAL__"
assert_file_not_contains "${S_LOG}/xkeen.log" "-start" "Scenario 15b: must NOT start xkeen when caller MAC is unbound"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 15b: xray must remain stopped"
[ -f "${S_OPT}/etc/xray/configs/05_routing.json" ] || fail "Scenario 15b: validated configs must remain intact"
pass "Scenario 15 (#7): IPv6 caller ip neigh MAC lookup bound Policy0; unconfirmed MAC returned exit 20 without starting XKeen"

# ===========================================================================
# Scenario 16 (#11): Clean-install manifest was_installed:false, preserve larger
#                    start_delay=90, and gate delays/reboot banner on autostart
# ===========================================================================
# 16a: Clean install -> manifest.json records was_installed: false & had_xkeen_json: false
setup_sandbox "s16a_clean_manifest"
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray" "${S_OPT}/etc/xkeen/xkeen.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16a: stage1 failed: $(cat "${CASE_DIR}/s1.err")"
assert_eq "$(jq -r '.was_installed' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 16a: clean install manifest must have was_installed: false"
assert_eq "$(jq -r '.had_xkeen_json' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 16a: clean install manifest must have had_xkeen_json: false"
run_setup --commit >/dev/null 2>&1 || true

# 16b: Pre-existing init_delay=30 & start_delay=90 preserved on --commit
setup_sandbox "s16b_preserve_delays"
sed 's/^init_delay=.*/init_delay="30"/; s/^start_delay=.*/start_delay="90"/' "${S_OPT}/etc/init.d/S05xkeen" > "${S_OPT}/etc/init.d/S05xkeen.tmp"
mv -f "${S_OPT}/etc/init.d/S05xkeen.tmp" "${S_OPT}/etc/init.d/S05xkeen"
chmod 755 "${S_OPT}/etc/init.d/S05xkeen"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16b: stage1 failed"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 16b: commit failed"
assert_file_not_contains "${S_LOG}/xkeen.log" " -di 20" "Scenario 16b: must NOT clobber init_delay=30"
assert_file_not_contains "${S_LOG}/xkeen.log" " -d 60" "Scenario 16b: must NOT clobber start_delay=90"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'start_delay="90"' "Scenario 16b: S05xkeen must retain start_delay=90"

# 16c: autoStart=false skips -di/-d/-auto on and omits reboot banner
setup_sandbox "s16c_no_autostart"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
jq '.autoStart = false' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16c: stage1 failed"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 16c: commit failed"
assert_file_not_contains "${S_LOG}/xkeen.log" " -di " "Scenario 16c: must NOT run -di when autoStart=false"
assert_file_not_contains "${S_LOG}/xkeen.log" " -d " "Scenario 16c: must NOT run -d when autoStart=false"
assert_file_not_contains "${S_LOG}/xkeen.log" " -auto on" "Scenario 16c: must NOT run -auto on when autoStart=false"
assert_file_not_contains "${CASE_DIR}/c.err" "НЕ ПОДТВЕРЖДЁН ДО РЕАЛЬНОЙ ПЕРЕЗАГРУЗКИ" "Scenario 16c: must omit reboot banner when autoStart=false"
pass "Scenario 16 (#11): clean manifest was_installed=false, preserved start_delay=90, gated delays & reboot banner on autostart"

# ===========================================================================
# Scenario 17 (#13): Zero orphan sleep after --commit & read_line_with_timeout FD close
# ===========================================================================
setup_sandbox "s17_clean_canary_reap"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
AEGIS_CANARY_SECONDS=180 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 17: stage1 failed"
sleep 1
_wpid17="$(cat "${S_TMP}/.aegis-canary.pid" 2>/dev/null || true)"
_spid17="$(cat "${S_TMP}/.aegis-canary.pid.sleep" 2>/dev/null || true)"
[ -n "$_wpid17" ] && [ -n "$_spid17" ] || fail "Scenario 17: expected canary & sleep PID files"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" || fail "Scenario 17: commit failed"
[ ! -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 17: canary pid file must be removed"
[ ! -f "${S_TMP}/.aegis-canary.pid.sleep" ] || fail "Scenario 17: canary sleep pid file must be removed"
if kill -0 "$_wpid17" 2>/dev/null; then
    fail "Scenario 17: canary watchdog PID $_wpid17 survived --commit"
fi
if kill -0 "$_spid17" 2>/dev/null; then
    fail "Scenario 17: orphan sleep 180 PID $_spid17 survived --commit"
fi

# Also verify --wait-stdin-verdict timeout closes stdout EOF cleanly without hanging
_rc=0
_t0="$(date +%s)"
( sleep 4 ) | AEGIS_STDIN_TIMEOUT=1 run_setup --lazy --wait-stdin-verdict --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/t.out" 2>"${CASE_DIR}/t.err" || _rc=$?
_t1="$(date +%s)"
[ "$_rc" -ne 0 ] || fail "Scenario 17b: timeout verdict must exit non-zero"
assert_file_contains "${CASE_DIR}/t.out" "__AEGIS_STAGE1_OK__" "Scenario 17b: must emit __AEGIS_STAGE1_OK__"
pass "Scenario 17 (#13): Zero orphan sleep 180 after --commit and clean --wait-stdin-verdict timeout"

# ===========================================================================
# Scenario 18 (Real NDMS 5.02.C.2.0-1 Titan SE): table4 (no .table),
#              Bridge5 state=up/connected=no, unregistered host auto-register,
#              and ip rule fallback when table4/table omitted
# ===========================================================================
# 18a: Existing Policy0 with real NDMS 5.2 schema (table4: 4096, NO .table) + unregistered host
setup_sandbox "s18a_real_ndms52_table4"
printf '{"Policy0":{"description":"Xkeen","mark":"ffffaaa","table4":4096,"route4":{"route":[{"destination":"0.0.0.0/0","gateway":"192.168.100.1","interface":"GigabitEthernet1","rejecting":false}]}}}\n' > "${S_STATE}/policies.json"
printf '{"GigabitEthernet1":{"id":"GigabitEthernet1","interface-name":"ISP","system-name":null,"global":true,"defaultgw":true,"connected":"yes","link":"up","state":"up","address":"192.168.100.159"},"Bridge5":{"id":"Bridge5","interface-name":"Bridge5","global":true,"defaultgw":false,"connected":"no","link":"down","state":"up"}}\n' > "${S_STATE}/interfaces.json"
printf '{"host":[{"ip":"192.168.10.85","mac":"02:25:0c:d8:4d:0c","name":"Mac","hostname":"Mac","registered":false,"policy":""}]}\n' > "${S_STATE}/hotspot.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="192.168.10.85 61455 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18a: NDMS 5.2 table4 policy must pass (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 18a: must emit __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=known host Mac 02:25:0c:d8:4d:0c" "Scenario 18a: must auto-register unregistered host"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host 02:25:0c:d8:4d:0c policy Policy0" "Scenario 18a: must bind Mac to Policy0"
run_setup --commit >/dev/null 2>&1 || true

# 18b: From-scratch policy creation with real Titan SE interfaces (GigabitEthernet1 + disconnected Bridge5 state=up)
setup_sandbox "s18b_real_ndms52_create"
printf '{}\n' > "${S_STATE}/policies.json"
printf '{"GigabitEthernet1":{"id":"GigabitEthernet1","interface-name":"ISP","system-name":null,"global":true,"defaultgw":true,"connected":"yes","link":"up","state":"up","address":"192.168.100.159"},"WifiMaster0/WifiStation0":{"id":"WifiMaster0/WifiStation0","global":true,"defaultgw":false,"connected":"no","link":"down","state":"down"},"Bridge5":{"id":"Bridge5","interface-name":"Bridge5","global":true,"defaultgw":false,"connected":"no","link":"down","state":"up"}}\n' > "${S_STATE}/interfaces.json"
printf '{"host":[{"ip":"192.168.10.85","mac":"02:25:0c:d8:4d:0c","name":"Mac","hostname":"Mac","registered":true,"policy":""}]}\n' > "${S_STATE}/hotspot.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="192.168.10.85 61455 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18b: from-scratch Titan SE policy creation must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip policy Policy0 permit global GigabitEthernet1" "Scenario 18b: must permit GigabitEthernet1 ignoring Bridge5"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host 02:25:0c:d8:4d:0c policy Policy0" "Scenario 18b: must bind caller MAC"
run_setup --commit >/dev/null 2>&1 || true
# 18c: Dual-stack VPS returning IPv6 on cloudflare trace + IPv4 on ipv4.icanhazip.com -> emits BOTH in __AEGIS_VPN_IP__
setup_sandbox "s18c_dualstack_vpn_ip"
printf '2001:db8::42\n' > "${S_STATE}/probe_ip_all"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18c: dual-stack probe must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=2001:db8::42,198.51.100.42" "Scenario 18c: must emit both IPv6 trace IP and IPv4 fallback IP"
run_setup --commit >/dev/null 2>&1 || true
pass "Scenario 18 (Real NDMS 5.2 Titan SE): table4 resolution, Bridge5 filtering, host auto-registration, from-scratch Policy0 creation & dual-stack __AEGIS_VPN_IP__ passed"

printf '\nALL %d/18 SCENARIOS PASSED (0 failures)\n' "$PASS_COUNT"
