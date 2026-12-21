import { Redirect, Route } from 'react-router-dom';
import {
  IonApp,
  IonBadge,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
  setupIonicReact,
  isPlatform
} from '@ionic/react';
import { useStoreState } from 'pullstate';
import ChatUnreadStore from './store/ChatUnread';
import AppPrefsStore from './store/AppPrefsStore';
import { applyKeepAwake } from './utils/KeepAwakeHelper';
import { IonReactRouter } from '@ionic/react-router';
import { chatboxEllipses, bluetooth, settings, globe, move, informationCircleOutline } from 'ionicons/icons';
import Tab1 from './pages/Connect';
import Tab2 from './pages/Settings';
import Tab3 from './pages/Chat';
import Mheard from './pages/Mheard';
import Info from './pages/Info';
import Map from './pages/Map';
import PageErrorBoundary from './components/PageErrorBoundary';

/* Core CSS required for Ionic components to work properly */
import '@ionic/react/css/core.css';

/* Basic CSS for apps built with Ionic */
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';

/* Optional CSS utils that can be commented out */
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

/**
 * Ionic Dark Mode
 * -----------------------------------------------------
 * For more info, please see:
 * https://ionicframework.com/docs/theming/dark-mode
 */

/* import '@ionic/react/css/palettes/dark.always.css'; */
/* import '@ionic/react/css/palettes/dark.class.css'; */
import '@ionic/react/css/palettes/dark.system.css';

/* Theme variables */
import './theme/variables.css';

// AppState Fore-Background
import AppActiveState from './store/AppActive';
import { useEffect } from 'react';
import { App } from '@capacitor/app';

import DataBaseService from './DBservices/DataBaseService';
import { EdgeToEdge } from '@capawesome/capacitor-android-edge-to-edge-support';



setupIonicReact();

const Appl: React.FC = () => {

  // green "unread" dot on the Chat tab icon: on while any channel still has an
  // unread (green) segment marker, off once all channels are read.
  const chatHasUnread = useStoreState(ChatUnreadStore, s => Object.keys(s.segments).length > 0);

  // "monitoring mode": keep the screen on while the app is foreground so the WebView
  // JS is never paused (live messages + notifications, no Doze gap). Applied on the
  // pref and on foreground/background transitions; released when off or backgrounded.
  const keepScreenOn = useStoreState(AppPrefsStore, s => s.keepScreenOn);
  const appActiveKA = useStoreState(AppActiveState, s => s.active);
  useEffect(() => {
    applyKeepAwake(keepScreenOn && appActiveKA);
  }, [keepScreenOn, appActiveKA]);


    // set background for the edge to edge support header
  const setBackgroundColor = async () => {
    await EdgeToEdge.setBackgroundColor({ color: '#000000' });
    //await StatusBar.setStyle({ style: Style.Light });
  };

  // set initial app is axctive state and add event listener
  useEffect(() => {

    // set the edge to edge background color when darkmode is enabled
    if(isPlatform('android')) {
      const isDarkMode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

      if (isDarkMode) {
        console.log('Dark mode is enabled');
        // set the background color for the edge to edge support
        setBackgroundColor().then(() => {
          console.log("Edge to Edge Background Color set to black");
        }).catch((error) => {
          console.log(1, "Error setting Edge to Edge Background Color: " + error);
        });
      } else {
        console.log('Light mode is enabled');
      }
    }

    // init DB
    const initDB = async () => {
      console.log('Initializing Database');
      await DataBaseService.initializeDatabase();
    };
    // call init DB
    initDB();
    
    // COMING BACK FROM THE BACKGROUND, ANDROID SOMETIMES SHOWS A BLANK PAGE.
    // After a short trip to another app the content is white on return - and a single tap
    // on the screen brings it back, WITHOUT scrolling and with the "new messages" markers
    // still where they were (DL9SAU, 2026-08-29). That is the whole diagnosis: a tap
    // changes nothing, it only forces a repaint, so DOM and state were intact all along.
    // What was never redrawn is the WebView's composited layer - below anything React can
    // see, which is why nothing in the app's code looks wrong. So we do what the tap does:
    // invalidate the layer with an invisible style change.
    //
    // NOT the two tricks the web suggests for this: window.scrollBy(0,1) would move the
    // chat, and toggling display:none would throw away the message list's scroll position.
    // Both would wreck exactly the behaviour that is right today.
    //
    // The revert runs on a timer, not requestAnimationFrame: the stalled frame loop is
    // precisely what we suspect here, and a callback that never fires would leave the
    // style behind (invisible, but sloppy). Twice, because the resume event can arrive
    // before the surface is ready again - it costs two style writes.
    const repaintNudge = () => {
      const b = document.body;
      b.style.opacity = '0.999';
      setTimeout(() => { b.style.opacity = ''; }, 50);
    };

    // check wether app is in background or not
    App.addListener('appStateChange', ({ isActive }) => {
      console.log('App state changed. Is active?', isActive);
      // update config in store state
      const newAppstate = isActive;
      AppActiveState.update(s => {
        s.active = newAppstate;
      });
      if (isActive && isPlatform('hybrid')) {   // native app only - a browser tab repaints itself
        repaintNudge();
        setTimeout(repaintNudge, 350);
      }
    });
  }, []);


  return (

    <IonApp>
    <IonReactRouter>
      <IonTabs>
        <IonRouterOutlet>
          <Route exact path="/connect">
            <PageErrorBoundary name="Connect"><Tab1 /></PageErrorBoundary>
          </Route>
          <Route exact path="/settings">
            <PageErrorBoundary name="Settings"><Tab2 /></PageErrorBoundary>
          </Route>
          <Route path="/chat">
            <PageErrorBoundary name="Chat"><Tab3 /></PageErrorBoundary>
          </Route>
          <Route path="/map">
            <PageErrorBoundary name="Map"><Map /></PageErrorBoundary>
          </Route>
          <Route path="/mheard">
            <PageErrorBoundary name="MHeard"><Mheard /></PageErrorBoundary>
          </Route>
          <Route path="/info">
            <PageErrorBoundary name="Info"><Info /></PageErrorBoundary>
          </Route>
          <Route exact path="/">
            <Redirect to="/connect" />
          </Route>
        </IonRouterOutlet>
        <IonTabBar slot="bottom">
          <IonTabButton tab="tab1" href="/connect">
            <IonIcon aria-hidden="true" icon={bluetooth} />
          </IonTabButton>
          <IonTabButton tab="tab2" href="/settings">
            <IonIcon aria-hidden="true" icon={settings} />
          </IonTabButton>
          <IonTabButton tab="info" href="/info">
            <IonIcon aria-hidden="true" icon={informationCircleOutline} />
          </IonTabButton>
          <IonTabButton tab="tab3" href="/chat">
            <IonIcon aria-hidden="true" icon={chatboxEllipses} />
            {chatHasUnread && (
              <IonBadge
                color="success"
                style={{
                  minWidth: '12px',
                  height: '12px',
                  padding: '0',
                  borderRadius: '50%',
                }}
              />
            )}
          </IonTabButton>
          <IonTabButton tab="map" href="/map">
            <IonIcon aria-hidden="true" icon={globe} />
          </IonTabButton>
          <IonTabButton tab="mheard" href="/mheard">
            <IonIcon aria-hidden="true" icon={move} />
          </IonTabButton>
          
        </IonTabBar>
      </IonTabs>
    </IonReactRouter>
  </IonApp>

)};

export default Appl;
