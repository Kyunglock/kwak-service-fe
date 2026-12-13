FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

# 빌드 타임에 구워지는 API base URL. 모두 nginx 프록시 경로 접두어(prefix)로,
# 브라우저는 프론트와 동일 출처로 요청 -> nginx 가 api-gateway 로 프록시한다.
# (compose 의 build.args 로 오버라이드 가능)
ARG VITE_API_BASE_URL=/portal
ARG VITE_SURVEY_API_BASE_URL=/survey
ARG VITE_STOCK_ADVISOR_API_BASE_URL=/advisor
ARG VITE_GURU_API_BASE_URL=/portal
ARG VITE_MARKET_ANALYSIS_BASE_URL=/market
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_SURVEY_API_BASE_URL=$VITE_SURVEY_API_BASE_URL \
    VITE_STOCK_ADVISOR_API_BASE_URL=$VITE_STOCK_ADVISOR_API_BASE_URL \
    VITE_GURU_API_BASE_URL=$VITE_GURU_API_BASE_URL \
    VITE_MARKET_ANALYSIS_BASE_URL=$VITE_MARKET_ANALYSIS_BASE_URL

RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
