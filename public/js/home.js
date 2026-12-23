/********************************************* Affichage des vignettes ********************************************************/
 function Acquitter_synoptique( )
  { var json_request = { syn_page: Synoptique.page };
    Send_to_API ( 'POST', "/syn/ack", json_request, function ()
     { Show_toast_ok ( "Synoptique acquitté" );
     }, null);
  }
/********************************* Imprime le canvas du synoptique en mode paysage ********************************************/
 function Imprimer_synoptique( )
  { var trame = document.getElementById("idTrame");
    if (!trame) { Show_shell_error ( "Impression impossible : synoptique introuvable" ); return; }
    var popup = window.open ( "", "_blank" );
    if (!popup) { Show_shell_error ( "Impression impossible : autorisez les pop-ups pour ce site" ); return; }
    var doc = popup.document;
    doc.documentElement.lang = "fr";
    doc.title = Synoptique.page + " - " + Synoptique.libelle;
    var style = doc.createElement("style");
    style.textContent =
      " @page { size: A4 landscape; margin: 5mm; }" +
      " html, body { margin: 0; padding: 0; }" +
      " svg { display: block; width: 100%; height: auto; -webkit-print-color-adjust: exact; print-color-adjust: exact; }";
    doc.head.appendChild(style);
    var copie = doc.importNode(trame, true);
    var chargements = Array.from(copie.querySelectorAll("image"))
                           .filter ( image => image.getAttribute("href") || image.getAttributeNS("http://www.w3.org/1999/xlink", "href") )
                           .map ( image => new Promise ( function ( resolve, reject )
                            { image.addEventListener("load", resolve, { once: true });
                              image.addEventListener("error", reject, { once: true });
                            } ) );
    doc.body.appendChild(copie);
    Promise.all(chargements).then ( function ()
     { if (popup.closed) return;
       popup.onafterprint = function () { popup.close(); };
       popup.focus();
       popup.print();
     }, function ()
     { if (!popup.closed) popup.close();
       Show_shell_error ( "Impression impossible : une image du synoptique n'a pas pu être chargée" );
     } );
  }
/********************************************* Appelé au chargement de la page ************************************************/
 function Charger_un_synoptique ( syn_page )
  { var idSectionPasserelles = $('#idSectionPasserelles');    var idSectionCameras     = $('#idSectionCameras');    var idSectionLightSyn    = $('#idSectionLightSyn');
    var idSectionHeavySyn    = $('#idSectionHeavySyn');
    var idSectionTableaux    = $('#idSectionTableaux');
    var idSectionTableauxFS  = $('#idSectionTableauxFS');
    var idSectionMessages    = $('#idSectionMessages');

    console.log("------------------------------ Chargement synoptique "+syn_page);

    Send_to_API ( "GET", "/syn/show", (syn_page ? "syn_page=" + syn_page : null), function(Response)
     { console.log(Response);
       if (Synoptique && Synoptique.page)
        { Mqtt_unsubscribe ( "DLS_VISUEL/" + Synoptique.page );
          Mqtt_unsubscribe ( "DLS_HISTO/"+ Synoptique.page );
          Mqtt_unsubscribe ( "DLS_HISTO/#" );
        }
       Synoptique = Response;
       Mqtt_subscribe ( "DLS_VISUEL/" + Synoptique.page );
       if (Synoptique.syn_id != 1) Mqtt_subscribe ( "DLS_HISTO/"+ Synoptique.page );
                              else Mqtt_subscribe ( "DLS_HISTO/#" );

       window.history.replaceState( null, "", Response.page );                                  /* Affiche la page dans l'URL */
/*------------------------------------------------------------ Barre de navigation -------------------------------------------*/
       $('#idNavSynoptique')
        .empty()
        .prepend( "<a class='nav-link rounded d-none d-md-inline' href='#'> <span>"+Synoptique.libelle+"</span></a>" );
       $.each ( Response.parent_syns, function (i, syn)
                 { var bread = $('<a>').addClass('nav-item')
                                .append($('<img>').attr("src", localStorage.getItem("static_data_url")+"/img/"+syn.image)
                                                  .attr("alt", syn.libelle)
                                                  .attr("data-bs-toggle", "tooltip")
                                                  .attr("data-bs-placement", "bottom")
                                                  .attr("title", syn.libelle)
                                                  .off("click").on("click", () => { Charger_un_synoptique( syn.page ); } )
                                                  .addClass("wtd-menu") );
                   $('#idNavSynoptique').prepend ( bread );
                   $('#idNavSynoptique').prepend ( "<span class='navbar-text text-secondary'>></span>" );
                 }
              );
/*--------------------------------------------------- Passerelles ------------------------------------------------------------*/
       idSectionPasserelles.empty();
       $.each ( Synoptique.child_syns, function (i, syn)
                 { idSectionPasserelles.append ( Creer_passerelle ( syn ) );
                   Set_syn_vars ( null, syn );
                 }
              );
       /*Set_syn_vars ( Synoptique.id, Synoptique.syn_vars.filter ( function(ssitem) { return ssitem.id==Response.id } )[0] );*/
       $.each ( Synoptique.horloges, function (i, horloge)
                 { idSectionPasserelles.append ( Creer_horloge ( horloge ) ); }
              );

/*---------------------------------------------------- Caméras ---------------------------------------------------------------*/
       if (typeof Arreter_toutes_cameras === "function") Arreter_toutes_cameras();
       idSectionCameras.empty();
       $.each ( Synoptique.cameras, function (i, camera)
                 { idSectionCameras.append ( Creer_camera ( camera ) ); }
              );

/*---------------------------------------------------- Affichage léger -------------------------------------------------------*/
       idSectionLightSyn.empty();
       if (Synoptique.mode_affichage == false)
        { $.each ( Synoptique.visuels, function (i, visuel)
                    { var card = Creer_light_visuel ( visuel );
                      idSectionLightSyn.append ( card );
                      Changer_etat_visuel ( visuel );
                    }
              );
        }
/*---------------------------------------------------- Affichage lourd -------------------------------------------------------*/
       idSectionHeavySyn.empty().css("position","relative");
       $("#idSectionHeavySynTitle").empty();
       if (Synoptique.mode_affichage == true && (Synoptique.nbr_visuels > 0) )
        { Trame = Trame_new ("idSectionHeavySyn");
          Trame.on( "dblclick", function ()
           { if (!document.fullscreenElement) document.getElementById("idSectionHeavySyn").requestFullscreen();
                                         else document.exitFullscreen();

           });
          $("#idSectionHeavySynTitle").append ( $("<div>").addClass("col-auto")
                                                 .append ( $("<h2>").addClass("text-white")
                                                           .text ( Synoptique.page + " - " + Synoptique.libelle + "(#" + Synoptique.syn_id + ")" )
                                                         )
                                              )
                                      .append ( $("<div>").addClass("col-auto ms-auto btn-group align-items-center")
                                                 .append ( $("<button>").addClass("btn btn-primary")
                                                             .text ( "Acquitter" )
                                                             .on("click", () => { Acquitter_synoptique() } )
                                                         )
                                                 .append ( $("<button>").addClass("btn btn-secondary")
                                                             .attr ( "title", "Imprimer le synoptique" )
                                                             .append ( $("<i>").addClass("fas fa-print") )
                                                             .on("click", () => { Imprimer_synoptique() } )
                                                         )
                                              );
          $.each ( Synoptique.visuels, function (i, visuel)
                    { if (visuel.forme == null)
                       { console.log ( "new null at " + visuel.posx + " " + visuel.posy );
                         Trame.new_from_image ( visuel, visuel.icone+".gif" );
                       }
                      else if (visuel.controle=="complexe")
                       {      if (visuel.forme=="bouton")  { Trame.new_button  ( visuel ); }
                         else if (visuel.forme=="encadre") { Trame.new_encadre ( visuel ); }
                         else if (visuel.forme=="comment") { Trame.new_comment ( visuel ); }
                         else if (visuel.forme=="cadran" && visuel.mode=="horaire") { Trame.new_cadran_horaire ( visuel ); }
                         else if (visuel.forme=="cadran" && visuel.mode=="texte")   { Trame.new_cadran_texte   ( visuel ); }
                         else { console.log (" Forme " + visuel.forme + " and mode " + visuel.mode + " inconnu. Dropping.");
                                visuel.Set_state = new function ( etat ) { console.log("Icon error"); };
                              }
                       }
                      else if (visuel.controle=="by_mode")       { Trame.new_by_mode ( visuel );       }
                      else if (visuel.controle=="by_color")      { Trame.new_by_color( visuel );       }
                      else if (visuel.controle=="by_mode_color") { Trame.new_by_mode_color ( visuel ); }
                      else if (visuel.controle=="by_js")         { Trame.new_by_js ( visuel ); }
                      else if (visuel.controle=="static")
                       { Trame.new_static( visuel, visuel.forme+"."+visuel.extension ); }

                      if (visuel.svggroupe !== undefined)
                       { visuel.svggroupe.on ( "click", function (event) { Clic_sur_visuel ( event, visuel ) }, false );
                         visuel.svggroupe.add("<title>"+htmlEncode(visuel.libelle)+"</title>");
                       }
                    }
                 );
        }
/*---------------------------------------------------- Affichage des messages ------------------------------------------------*/
       if (DataTable.isDataTable('#idTableMessages')) { $('#idTableMessages').DataTable().ajax.reload(null, false); }
       else $("#idTableMessages").empty().DataTable(
        { pageLength : 50,
          fixedHeader: true, paging: false, ordering: true, searching: true,
          ajax: { url : $ABLS_API+"/histo/alive", type : "GET", dataSrc: "histo_msgs", contentType: "application/json",
                  data: function (d) { d.syn_page=Synoptique.page },
                  error: function ( xhr, status, error ) { Show_shell_error(xhr.statusText); }
                },
          rowId: "histo_msg_id",
          createdRow: function( row, item, dataIndex )
              { if (item.typologie==0 || item.typologie==4 || item.typologie==5 || item.nom_ack!=null) return;
                $(row).css( "cursor", "pointer" ).on( "click", function (event)
                 { if ($(event.target).closest("a, button").length) return; /* Liens et bouton Acquit gérés à part */
                   Msg_acquitter ( item.histo_msg_id );
                 });
              },
             columns:
              [ { "data": null, "title":"-", "className": "align-middle text-center bg-dark d-none d-sm-table-cell ",
                  "render": function (item)
                 { var classe = 'wtd-vignette';
                   if ( MSG_TYPOLOGIE[item.typologie].cligno && item.date_fixe == null) classe = classe + ' wtd-cligno';
                   return("<img class='"+classe+"' src='https://static.abls-habitat.fr/img/"+MSG_TYPOLOGIE[item.typologie].img+"'>");
                 }
                },
                { "data": null, "title":"Apparition", "className": "align-middle text-center d-none d-sm-table-cell bg-dark",
                  "render": function (item)
                    { return( "<p class="+MSG_TYPOLOGIE[item.typologie].classe+"> "+htmlEncode(item.date_create)+"</p>" ); }
                },
                { "data": null, "title":"Objet", "className": "align-middle text-center bg-dark",
                  "render": function (item)
                    { return( "<p class="+MSG_TYPOLOGIE[item.typologie].classe+"> "+htmlEncode(item.dls_shortname)+"</p>" ); }
                },
                { "data": null, "title":"Message", "className": "align-middle text-center bg-dark",
                  "render": function (item)
                    { return( "<p class="+MSG_TYPOLOGIE[item.typologie].classe+"> "+htmlEncode(item.libelle)+"</p>" ); }
                },
                { "data": null, "title":"Acquit", "className": "align-middle text-center text-white d-none d-lg-table-cell bg-dark",
                  "render": function (item)
                    { if (item.typologie==0) return("-"); /* etat */
                      if (item.typologie==4) return("-"); /* veille */
                      if (item.typologie==5) return("-"); /* attente */
                      if (item.nom_ack!=null) return("<p class="+MSG_TYPOLOGIE[item.typologie].classe+"> "+htmlEncode(item.nom_ack)+"</p>");
                      return("<button class='btn btn-outline-light btn-sm' onclick='Msg_acquitter("+item.histo_msg_id+"); return false;'>Acquit</button>");
                    }
                },
              ],
             order: [ [1, "desc"] ],
        });
/*---------------------------------------------------- Affichage des tableaux ------------------------------------------------*/
       idSectionTableaux.empty();
       if (Synoptique.nbr_tableaux>0)
        { $.each ( Synoptique.tableaux, function (i, tableau)
           { maps = Synoptique.tableaux_map.filter ( function (item) { return(item.tableau_id==tableau.tableau_id) } );
             if (tableau.mode == 0)
              { Charger_tableau_by_courbe ( "idSectionTableaux", tableau, maps );
                $('#idTableau-'+tableau.tableau_id).off("click").on("click", function ()
                 { $('#idTableau-'+tableau.tableau_id+"-div").toggleClass("w-100"); } );
                $('#idTableau-'+tableau.tableau_id).off("dblclick").on( "dblclick", function ()
                 { if (!document.fullscreenElement) document.getElementById("idTableau-"+tableau.tableau_id+"-div").requestFullscreen();
                   else document.exitFullscreen();
                 });
              }
             if (tableau.mode == 1)
              { Charger_tableau_by_table ( "idSectionTableaux", tableau, maps );
                $('#idTableau-'+tableau.tableau_id).off("click").on("click", function ()
                 { $('#idTableau-'+tableau.tableau_id+"-div").toggleClass("w-100"); } );
              }
           });
        }
     }, null );
 }
/******************************************************************************************************************************/
/* Load_page: Appelé au chargement de la page                                                                                 */
/******************************************************************************************************************************/
 function Load_page ()
  { vars = window.location.pathname.split('/');
    var syn_page = null;
    if (vars[1] !== null) syn_page = vars[1];
    console.log ("Syn: loading " + vars[1] );

    document.addEventListener('pageshow', function (event)
     { if (!event.persisted) return;
       Charger_un_synoptique(Synoptique ? Synoptique.page : null);
     }, false);
    document.addEventListener('visibilitychange', function ()
     { if (document.hidden)
        { if (typeof Arreter_toutes_cameras === "function") Arreter_toutes_cameras();
          return;
        }
       Charger_un_synoptique(Synoptique ? Synoptique.page : null);
     }, false);
    document.addEventListener('contextmenu', function(e) { e.preventDefault(); });
    Load_mqtt( syn_page );                                                                             /* Charge la websocket */
    if ( /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) )
     { navigator.geolocation.watchPosition(
         (position) => { Send_to_API ( 'POST', "/user/set_gps", position.coords,
                                       function () { console.log("GPS success"); },
                                       function () { console.log("GPS error"); }
                                     );
                       },
         (error)    => { console.error("Erreur de géolocalisation :", error.message); },
          { enableHighAccuracy: false, // Précision maximale (plus de consommation de batterie)
            timeout: 10000, // Temps max avant échec (en ms)
            maximumAge: 600000, //cache de 5 minutes
          });
     }
    Charger_un_synoptique ( syn_page );
  }
/*----------------------------------------------------------------------------------------------------------------------------*/
