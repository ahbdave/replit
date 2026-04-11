{ pkgs }: {
  deps = [
    pkgs.novnc
    pkgs.x11vnc
    pkgs.xorg.xorgserver
    pkgs.firefox-esr
    pkgs.bashInteractive
    pkgs.nodePackages.bash-language-server
    pkgs.man
  ];
}