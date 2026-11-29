# Deployment Guide

## Deployment Options

| Option | Use Case |
|---|---|
| Docker Compose (VPS) | Small operator, single server |
| MongoDB Atlas + VPS | Managed DB, easier scaling |
| Docker Compose (Local) | Development |

---

## Option 1: VPS Deployment (Docker Compose)

### Requirements

- Ubuntu 22.04+ VPS (minimum 2 vCPU, 4 GB RAM)
- Domain name with DNS A record pointing to VPS IP
- Docker + Docker Compose installed

### Steps

#### 1. Prepare the VPS

```bash
# Update system
apt update && apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh
usermod -aG docker $USER

# Install Docker Compose plugin
apt install docker-compose-plugin -y
```

#### 2. Clone and configure

```bash
git clone https://github.com/your-org/cabledesk-crm.git /opt/cabledesk
cd /opt/cabledesk

# Create .env file for docker compose
cat > .env << EOF
MONGO_ROOT_USER=cabledesk_admin
MONGO_ROOT_PASS=$(openssl rand -base64 32)
JWT_SECRET=$(openssl rand -base64 64)
CORS_ORIGIN=https://your-domain.com
NODE_ENV=production
NEXT_PUBLIC_API_URL=https://api.your-domain.com/api/v1
EOF
```

#### 3. Generate MongoDB keyfile

```bash
mkdir -p docker/mongo
openssl rand -base64 756 > docker/mongo/keyfile
chmod 400 docker/mongo/keyfile
chown 999:999 docker/mongo/keyfile
```

#### 4. Start services

```bash
docker compose up -d
docker compose logs -f  # watch startup
```

#### 5. Set up Nginx reverse proxy

```nginx
server {
    listen 443 ssl;
    server_name api.your-domain.com;
    
    location / {
        proxy_pass http://localhost:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 443 ssl;
    server_name your-domain.com;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

```bash
# Install Certbot for SSL
apt install certbot python3-certbot-nginx -y
certbot --nginx -d your-domain.com -d api.your-domain.com
```

#### 6. Set up systemd for auto-restart

```bash
# /etc/systemd/system/cabledesk.service
[Unit]
Description=CableDesk CRM
After=docker.service
Requires=docker.service

[Service]
WorkingDirectory=/opt/cabledesk
ExecStart=docker compose up
ExecStop=docker compose down
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable cabledesk
systemctl start cabledesk
```

---

## Option 2: MongoDB Atlas + Node.js on VPS

### Setup MongoDB Atlas

1. Create a free/paid cluster at atlas.mongodb.com
2. Create database user with readWrite role on `cabledesk` database
3. Add VPS IP to Network Access whitelist
4. Enable backups (Atlas handles this)
5. Copy connection string (SRV format)

### Deploy API

```bash
# On VPS
cd /opt/cabledesk
pnpm install --frozen-lockfile
pnpm build

# Set env
export MONGODB_URI="mongodb+srv://user:pass@cluster.mongodb.net/cabledesk?retryWrites=true&w=majority"
export JWT_SECRET="$(openssl rand -base64 64)"
export NODE_ENV=production

# Start with PM2
npm install -g pm2
pm2 start apps/api/dist/server.js --name cabledesk-api
pm2 save
pm2 startup
```

### Deploy Web (Vercel)

1. Push to GitHub
2. Import project in Vercel
3. Set env vars in Vercel dashboard
4. Deploy

---

## Zero-Downtime Deployment

```bash
# Pull latest
git pull origin main

# Build new images
docker compose build

# Rolling restart (web first, then api)
docker compose up -d --no-deps web
sleep 10
docker compose up -d --no-deps api
```

## Monitoring

Recommended stack:
- **Logs**: pino → stdout → Docker logging driver → Loki
- **Metrics**: Prometheus + Grafana (optional)
- **Uptime**: Uptime Kuma (self-hosted) or Better Uptime

Health check endpoints for monitoring:
```
GET https://api.your-domain.com/health/live  → 200 OK
GET https://api.your-domain.com/health/ready → 200 OK (checks DB)
```

## Environment Variables Checklist (Production)

Before going live, verify:
- [ ] `JWT_SECRET` is at least 64 chars, randomly generated
- [ ] `MONGODB_URI` points to replica set
- [ ] `NODE_ENV=production`
- [ ] `CORS_ORIGIN` is your exact frontend domain
- [ ] `ENCRYPTION_KEY` is set for field encryption
- [ ] SMTP credentials configured for email receipts
- [ ] Backups configured and tested
- [ ] SSL certificates installed
- [ ] Firewall: only 80, 443 open (not 4000, 27017)
