#!/bin/sh
# Closes the host to the runner container (run as root; idempotent). Containers of other networks are already unreachable
# (Docker's isolation), but a container can still open a connection to the HOST itself through its bridge gateway or the
# host's own addresses: measured 2026-12-09, ssh (22) and the ERPNext port (8090) answered. This keeps only what the
# runner needs: replies, and HTTPS to the host's own address (the application's public URL, served by Caddy on 443,
# is reached through it). Everything else the container starts toward the host is dropped. Its traffic to the internet is
# not touched. Reinstall after a reboot with the unit erp-runner-isolate.service (same directory).
set -eu
net=10.77.200.0/24
chain=ERP-RUNNER-IN
iptables -N "$chain" 2>/dev/null || iptables -F "$chain"
iptables -A "$chain" -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A "$chain" -p tcp --dport 443 -j ACCEPT
iptables -A "$chain" -j DROP
iptables -C INPUT -s "$net" -j "$chain" 2>/dev/null || iptables -I INPUT 1 -s "$net" -j "$chain"
# Ports other containers publish on the host (ERPNext 8090, 9500) are not reached through INPUT: Docker rewrites the
# address and the packet is forwarded to that container's private address. Drop whatever this network sends to private
# ranges (other Docker networks, the host's Tailscale 100.64/10); the internet stays open.
iptables -N ERP-RUNNER-FWD 2>/dev/null || iptables -F ERP-RUNNER-FWD
for range in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10; do
  # 10.77.200.0/24 itself is inside 10/8 but a container never forwards to its own bridge.
  iptables -A ERP-RUNNER-FWD -d "$range" -j DROP
done
iptables -C DOCKER-USER -s "$net" -j ERP-RUNNER-FWD 2>/dev/null || iptables -I DOCKER-USER 1 -s "$net" -j ERP-RUNNER-FWD
echo "host closed to $net except HTTPS; chain $chain"
