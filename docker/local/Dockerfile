FROM composer:2.2 AS composer
FROM busybox:1.37.0-uclibc AS busybox
FROM php:8.0-cli-bullseye

RUN docker-php-ext-install pdo_mysql
COPY --from=composer /usr/bin/composer /usr/local/bin/composer
COPY --from=busybox /bin/busybox /usr/local/bin/busybox
RUN ln -s busybox /usr/local/bin/unzip
