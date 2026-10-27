FROM node:20-alpine

# Match the local CLI compatibility pins; this changes only development tools.
RUN apk add --no-cache openjdk17-jre \
  && npm install -g firebase-tools@13.35.1 \
  && npm install --prefix /usr/local/lib/node_modules/firebase-tools --omit=dev --ignore-scripts --no-audit --no-fund universal-analytics@0.5.3 @google-cloud/cloud-sql-connector@1.6.1

ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk
ENV PATH="${JAVA_HOME}/bin:${PATH}"
WORKDIR /firebase
COPY firebase.json firestore.rules .firebaserc ./
# The repository keeps one config; only the container listens on its internal interface.
RUN sed -i 's/127.0.0.1/0.0.0.0/g' firebase.json
EXPOSE 4100 8180 9199
CMD ["firebase", "emulators:start", "--only", "auth,firestore", "--project", "demo-study-progress"]
