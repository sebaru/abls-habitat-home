/******************************************************************************************************************************/
/* HOME/public/js/camera.js  Gestion des cameras dans les synoptiques                                                         */
/* Projet Abls-Habitat version 4.7       Gestion d'habitat                                                                    */
/* Auteur: LEFEVRE Sebastien                                                                                                  */
/******************************************************************************************************************************/
/*
 * camera.js
 * This file is part of Abls-Habitat
 *
 * Copyright (C) 1988-2026 - Sébastien LEFÈVRE
 *
 * Watchdog is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * Watchdog is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Watchdog; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin St, Fifth Floor,
 * Boston, MA  02110-1301  USA
 */
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_fermer_flux ( camera_id )
 { var mediaEl = document.getElementById("idCamera_"+camera_id);
   if (mediaEl)
    { mediaEl.cameraStopped = true;
      Camera_liberer_flux(mediaEl);
    }
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_liberer_flux ( mediaEl )
 { if (mediaEl.retryTimer !== undefined && mediaEl.retryTimer !== null)
    { clearTimeout(mediaEl.retryTimer);
      mediaEl.retryTimer = null;
    }
   if (mediaEl.hlsInstance)
    { mediaEl.hlsInstance.destroy();
      mediaEl.hlsInstance = null;
    }
   if (mediaEl.mp4Abort)
    { mediaEl.mp4Abort.abort();
      mediaEl.mp4Abort = null;
    }
   if (mediaEl.mp4Reader)
    { mediaEl.mp4Reader.cancel().catch(function() {});
      mediaEl.mp4Reader = null;
    }
   if (mediaEl.tagName === "VIDEO")
    { mediaEl.pause();
      mediaEl.removeAttribute("src");
      mediaEl.load();
    }
   else
    { mediaEl.removeAttribute("src"); }
   if (mediaEl.mp4ObjectUrl)
    { URL.revokeObjectURL(mediaEl.mp4ObjectUrl);
      mediaEl.mp4ObjectUrl = null;
    }
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_est_active ( videoEl )
 { return !videoEl.cameraStopped && document.getElementById(videoEl.id) === videoEl; }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_afficher_statut ( videoEl, message )
 { var statusEl = document.getElementById(videoEl.id + "_status");
   if (!statusEl) return;
   statusEl.textContent = message;
   statusEl.classList.toggle("d-none", !message);
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_programmer_reconnexion ( videoEl, callback, delai )
 { if (videoEl.retryTimer !== undefined && videoEl.retryTimer !== null)
    { clearTimeout(videoEl.retryTimer); }
   videoEl.retryTimer = setTimeout(function()
    { videoEl.retryTimer = null;
      if (Camera_est_active(videoEl)) callback();
    }, delai);
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Arreter_toutes_cameras ( )
 { $(".wtd-camera").each(function()
    { var camera_id = $(this).attr("data-camera-id");
      if (camera_id) Camera_fermer_flux(camera_id);
    });
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_is_hls ( url )
 { return url.indexOf(".m3u8") !== -1; }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_is_mjpeg ( url )
 { return (url.indexOf("format=mjpeg") !== -1 ||
           url.indexOf("format=mjpg") !== -1 ||
           url.indexOf(".mjpeg") !== -1 ||
           url.indexOf(".mjpg") !== -1 ||
           url.indexOf("mjpeg") !== -1);
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_attacher_hls ( videoEl, url, camera_id )
 { if (!Camera_est_active(videoEl)) return;
   var destroyed = false;
   var hls = new Hls(
    { enableWorker: true,
      liveSyncDurationCount: 5,
      liveMaxLatencyDurationCount: 10,
      maxBufferHole: 0.5,
      xhrSetup: function(xhr)
       { if (Token) xhr.setRequestHeader("Authorization", "Bearer " + Token); }
    });
   videoEl.muted = true;
   hls.loadSource(url);
   hls.attachMedia(videoEl);
   videoEl.hlsInstance = hls;

   hls.on(Hls.Events.MANIFEST_PARSED, function()
    { if (destroyed || !Camera_est_active(videoEl)) return;
      Camera_afficher_statut(videoEl, "");
      videoEl.muted = true;
      videoEl.play().catch(function(error)
       { if (destroyed) return;
         if (error.name === "NotAllowedError")
          { console.log("Camera " + camera_id + ": autoplay bloqué, en attente interaction utilisateur"); }
         else
          { console.error("Camera " + camera_id + ": lecture HLS impossible", error); }
       });
    });

   hls.on(Hls.Events.ERROR, function(event, data)
    { if (data.fatal && !destroyed && Camera_est_active(videoEl))
       { console.log("Camera " + camera_id + ": erreur fatale HLS " + data.type + " / " + data.details, data);
         destroyed = true;
         hls.destroy();
         videoEl.hlsInstance = null;

         var delai = (data.details === "fragParsingError") ? 3000 : 5000;
         console.log("Camera " + camera_id + ": reconnexion dans " + (delai/1000) + "s...");
         Camera_afficher_statut(videoEl, "Connexion à la caméra interrompue ; nouvel essai en cours.");
         Camera_programmer_reconnexion(videoEl, function()
          { Camera_attacher_hls(videoEl, url, camera_id); }, delai);
       }
    });
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_attacher_mp4 ( videoEl, url, camera_id )
 { var MediaSourceClass = window.ManagedMediaSource || window.MediaSource;
   if (!MediaSourceClass)
    { Camera_afficher_statut(videoEl, "Ce flux MP4 n’est pas pris en charge par ce navigateur.");
      console.error("Camera " + camera_id + ": MediaSource indisponible, flux MP4 non pris en charge");
      return;
    }

   if (!Camera_est_active(videoEl)) return;
   Camera_afficher_statut(videoEl, "");
   videoEl.muted = true;
   if (window.ManagedMediaSource && MediaSourceClass === window.ManagedMediaSource)
    { videoEl.disableRemotePlayback = true; }
   var abortController = new AbortController();
   videoEl.mp4Abort = abortController;
   var failed = false;

   var src = url + (url.indexOf("?") !== -1 ? "&" : "?") + "t=" + Date.now();
   var fetchOptions = { signal: abortController.signal, headers: {} };
   if (Token) fetchOptions.headers["Authorization"] = "Bearer " + Token;

   function fail ( error )
    { if (failed || abortController.signal.aborted || !Camera_est_active(videoEl)) return;
      failed = true;
      console.error("Camera " + camera_id + ": erreur flux MP4: " + error.message + ", reconnexion dans 5s...");
      Camera_liberer_flux(videoEl);
      Camera_afficher_statut(videoEl, "Connexion à la caméra interrompue ; nouvel essai dans 5 s.");
      Camera_programmer_reconnexion(videoEl, function()
       { Camera_attacher_mp4(videoEl, url, camera_id); }, 5000);
    }

   fetch(src, fetchOptions)
    .then(function(response)
     { if (!response.ok) throw new Error("HTTP " + response.status);
       if (!Camera_est_active(videoEl) || abortController.signal.aborted) return;
       if (!response.body) throw new Error("réponse sans flux");

       var mediaSource = new MediaSourceClass();
       videoEl.mp4ObjectUrl = URL.createObjectURL(mediaSource);
       videoEl.src = videoEl.mp4ObjectUrl;

       mediaSource.addEventListener("sourceopen", function()
        { if (abortController.signal.aborted || !Camera_est_active(videoEl)) return;
          try
           { var mime = 'video/mp4; codecs="avc1.42E01E,mp4a.40.2"';
             if (MediaSourceClass.isTypeSupported && !MediaSourceClass.isTypeSupported(mime)) mime = "video/mp4";
             if (MediaSourceClass.isTypeSupported && !MediaSourceClass.isTypeSupported(mime))
              { throw new Error("codec vidéo MP4 non pris en charge"); }
             var sourceBuffer = mediaSource.addSourceBuffer(mime);
             var reader = response.body.getReader();
             videoEl.mp4Reader = reader;

             function readNext()
              { if (failed || abortController.signal.aborted || !Camera_est_active(videoEl) || sourceBuffer.updating) return;
                reader.read().then(function(result)
                 { if (abortController.signal.aborted || !Camera_est_active(videoEl)) return;
                   if (result.done)
                    { if (mediaSource.readyState === "open") mediaSource.endOfStream();
                      fail(new Error("flux terminé"));
                      return;
                    }
                   sourceBuffer.appendBuffer(result.value);
                 }).catch(fail);
              }

             sourceBuffer.addEventListener("updateend", function()
              { if (failed || abortController.signal.aborted || !Camera_est_active(videoEl)) return;
                try
                 { if (sourceBuffer.buffered && sourceBuffer.buffered.length &&
                       videoEl.currentTime > 30 && sourceBuffer.buffered.start(0) < videoEl.currentTime - 30)
                    { sourceBuffer.remove(sourceBuffer.buffered.start(0), videoEl.currentTime - 30);
                      return;
                    }
                 }
                catch (error) { fail(error); return; }
                if (videoEl.paused)
                 { videoEl.muted = true;
                   videoEl.play().catch(function(error)
                    { if (error.name === "NotAllowedError")
                       { console.log("Camera " + camera_id + ": autoplay bloqué, en attente interaction utilisateur"); }
                      else
                       { console.error("Camera " + camera_id + ": lecture MP4 impossible", error); }
                    });
                 }
                readNext();
              });
             sourceBuffer.addEventListener("error", function()
              { fail(new Error("erreur du buffer vidéo")); });
             readNext();
           }
          catch (error) { fail(error); }
        });
     })
    .catch(function(error)
     { fail(error); });
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Camera_creer_mjpeg ( element_id, camera_name, camera_id, url )
 { var src = url + (url.indexOf("?") !== -1 ? "&" : "?") + "t=" + Date.now();
   return $('<img loading="lazy" referrerpolicy="no-referrer" />')
                                   .attr("id", element_id)
                                   .attr("title", camera_name)
                                   .attr("aria-label", camera_name)
                                   .attr("alt", camera_name)
                                   .attr("data-camera-id", camera_id)
                                   .attr("src", src)
                                   .addClass("wtd-camera");
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
function Creer_camera ( Response )
 { var camera_id  = Response.syn_camera_id;
   var element_id = "idCamera_"+camera_id;
   var url        = Response.url;
   var is_mjpeg   = Camera_is_mjpeg(url);

   var media = is_mjpeg
              ? Camera_creer_mjpeg(element_id, Response.camera_name, camera_id, url)
              : $('<video muted playsinline></video>')
                                   .attr("id", element_id)
                                   .attr("title", Response.camera_name)
                                   .attr("aria-label", Response.camera_name)
                                   .attr("data-camera-id", camera_id)
                                   .attr("controls", true)
                                   .addClass("wtd-camera");

   var card = $('<div></div>').addClass("row bg-transparent mb-3")
              .append( $('<div></div>').addClass("col text-center mb-1")
                       .append( media )
                     )
              .append( $('<div></div>').attr("id", element_id + "_status")
                       .addClass("w-100 text-center text-warning d-none")
                       .attr("role", "status")
                       .attr("aria-live", "polite")
                     )
              .append( $('<div></div>').addClass('w-100') )
              .append( $('<div></div>').addClass("col text-center")
                       .append( $('<span></span>').addClass("text-white").text(" "+Response.camera_name) )
                     );

   setTimeout(function()
    { var videoEl = document.getElementById(element_id);
      if (!videoEl) return;
      if (is_mjpeg) return;
      videoEl.cameraStopped = false;
      if (Camera_is_hls(url) && typeof Hls !== 'undefined' && Hls.isSupported())
       { Camera_attacher_hls(videoEl, url, camera_id); }
      else if (Camera_is_hls(url) && videoEl.canPlayType('application/vnd.apple.mpegurl'))
       { videoEl.src = url;
         videoEl.addEventListener('loadedmetadata', function()
          { if (!Camera_est_active(videoEl)) return;
            Camera_afficher_statut(videoEl, "");
            videoEl.play().catch(function(error)
             { if (error.name === "NotAllowedError")
                { console.log("Camera " + camera_id + ": autoplay bloqué, en attente interaction utilisateur"); }
               else
                { console.error("Camera " + camera_id + ": lecture HLS native impossible", error); }
             });
          });
         videoEl.addEventListener('error', function()
          { if (!Camera_est_active(videoEl)) return;
            Camera_afficher_statut(videoEl, "Lecture HLS impossible ; rechargez le synoptique.");
            console.error("Camera " + camera_id + ": échec de lecture HLS native");
          });
       }
      else
       { Camera_attacher_mp4(videoEl, url, camera_id); }
    }, 0);

   return(card);
 }
/*----------------------------------------------------------------------------------------------------------------------------*/
