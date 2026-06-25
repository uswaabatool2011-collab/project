FROM kalilinux/kali-rolling

RUN apt-get update && apt-get install -y \
    nmap \
    netcat-openbsd \
    curl \
    wget \
    vim \
    net-tools \
    iputils-ping \
    ssh \
    openssh-client \
    && apt-get clean

RUN wget https://github.com/tsl0922/ttyd/releases/latest/download/ttyd.x86_64 -O /usr/local/bin/ttyd \
    && chmod +x /usr/local/bin/ttyd

EXPOSE 7681

CMD ["ttyd", "-W", "-p", "7681", "bash"]